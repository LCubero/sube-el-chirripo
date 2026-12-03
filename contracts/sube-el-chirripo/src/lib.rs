#![no_std]
//! Sube el Chirripó: climb from San Gerardo (camp 0) to the summit (camp 6).
//! Each turn the player plays one of two dealt trail cards or camps.

mod errors;
mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, Address, Env, Vec};

pub use errors::Error;
use events::{FlagSet, Summit, TurnPlayed};
pub use types::{Climb, LeaderRow, PlayerStats, Totals, Turn};

const LEADERBOARD_LIMIT: u32 = 10;
const FLAG_STYLES: u32 = 6;

/// Number of trails to pick from (0, 1, 2).
pub const TRAILS: u32 = 3;
pub const CAMP_CARD: u32 = TRAILS;
pub const STARTING_HAND: (u32, u32) = (0, 1);
/// Camp 6 is the summit (3821 m).
pub const SUMMIT_CAMP: u32 = 6;

// Indexed by trail: (camp gain, landslide threshold, camp loss on landslide).
const TRAIL_RULES: [(u32, u32, u32); TRAILS as usize] = [(1, 1, 0), (2, 2, 0), (3, 3, 1)];

#[contract]
pub struct SubeElChirripo;

#[contractimpl]
impl SubeElChirripo {
    /// Plays a card from the current hand, or Acampar.
    pub fn play(env: Env, player: Address, card: u32) -> Result<Turn, Error> {
        player.require_auth();
        if card > CAMP_CARD {
            return Err(Error::InvalidTrail);
        }

        let (climb, fell) = storage::live_climb(&env, &player);
        let rested = card == CAMP_CARD;
        if !rested && card != climb.hand.0 && card != climb.hand.1 {
            return Err(Error::CardNotInHand);
        }
        let camp_before = climb.camp;
        let turns = climb.turns + 1;

        let (roll, landslide, quetzal, camp) = if rested {
            (0, false, false, camp_before)
        } else {
            let (gain, threshold, penalty) = TRAIL_RULES[card as usize];
            // Fine for a game with no stakes; never for secrets or money.
            let roll = env.prng().gen_range::<u64>(1..=6) as u32;
            let landslide = roll <= threshold;
            let quetzal = !landslide && env.prng().gen_range::<u64>(1..=20) == 1;
            let camp = if landslide {
                camp_before.saturating_sub(penalty)
            } else {
                (camp_before + gain).min(SUMMIT_CAMP)
            };
            (roll, landslide, quetzal, camp)
        };

        TurnPlayed {
            player: player.clone(),
            card,
            rested,
            roll,
            landslide,
            camp,
            quetzal,
        }
        .publish(&env);

        let mut stats = storage::player(&env, &player);
        let mut totals = storage::totals(&env);
        let mut rows = storage::leaderboard(&env);
        stats.quetzals += u32::from(quetzal);
        stats.turns_total += 1;
        stats.landslides += u64::from(landslide);
        stats.rests += u64::from(rested);
        stats.falls += u64::from(fell);
        totals.turns += 1;

        let summit = camp == SUMMIT_CAMP;
        let (expires_ledger, hand) = if summit {
            storage::clear_climb(&env, &player);
            totals.summits += 1;
            stats.flags += 1;
            stats.best = if stats.best == 0 {
                turns
            } else {
                stats.best.min(turns)
            };
            upsert_leader(
                &mut rows,
                LeaderRow {
                    player: player.clone(),
                    best: stats.best,
                    flags: stats.flags,
                    quetzals: stats.quetzals,
                    flag_style: stats.flag_style,
                },
            );
            Summit {
                player: player.clone(),
                flags: stats.flags,
                turns,
                best: stats.best,
            }
            .publish(&env);
            (0, STARTING_HAND)
        } else {
            // A ranked player's row mirrors their record, so a quetzal found
            // between summits shows up (and breaks ties) right away.
            if quetzal && rows.iter().any(|row| row.player == player) {
                upsert_leader(
                    &mut rows,
                    LeaderRow {
                        player: player.clone(),
                        best: stats.best,
                        flags: stats.flags,
                        quetzals: stats.quetzals,
                        flag_style: stats.flag_style,
                    },
                );
            }
            let hand = deal_hand(&env);
            (storage::save_climb(&env, &player, camp, turns, hand), hand)
        };

        // Keep these writes outside the summit branch for a stable footprint.
        storage::save_player(&env, &player, &stats);
        storage::save_totals(&env, &totals);
        storage::save_leaderboard(&env, &rows);
        storage::touch_instance(&env);

        Ok(Turn {
            card,
            rested,
            hand,
            roll,
            landslide,
            camp_before,
            camp,
            expires_ledger,
            turns,
            summit,
            flags: stats.flags,
            best: stats.best,
            quetzal,
            quetzals: stats.quetzals,
        })
    }

    /// The player's current climb (camp 0 if none or expired).
    pub fn climb(env: Env, player: Address) -> Climb {
        storage::live_climb(&env, &player).0
    }

    /// The player's record (all zeros if none).
    pub fn player(env: Env, player: Address) -> PlayerStats {
        storage::player(&env, &player)
    }

    /// The top ten summit records, ranked by best turns, flags and quetzals.
    pub fn leaderboard(env: Env) -> Vec<LeaderRow> {
        storage::leaderboard(&env)
    }

    /// Summits and turns played by all players.
    pub fn totals(env: Env) -> Totals {
        storage::totals(&env)
    }

    pub fn set_flag(env: Env, player: Address, style: u32) -> Result<(), Error> {
        player.require_auth();
        if style >= FLAG_STYLES {
            return Err(Error::InvalidFlag);
        }
        let mut stats = storage::player(&env, &player);
        stats.flag_style = style;
        storage::save_player(&env, &player, &stats);

        let mut rows = storage::leaderboard(&env);
        if let Some(index) = rows.iter().position(|row| row.player == player) {
            let mut row = rows.get_unchecked(index as u32);
            row.flag_style = style;
            rows.set(index as u32, row);
        }
        // Always write: the instance must be in the write footprint even if the
        // player joins the board between simulation and execution.
        storage::save_leaderboard(&env, &rows);
        storage::touch_instance(&env);
        FlagSet { player, style }.publish(&env);
        Ok(())
    }
}

fn deal_hand(env: &Env) -> (u32, u32) {
    // Uniformly choose the one trail to leave out; the other two stay sorted.
    match env.prng().gen_range::<u64>(0..=2) {
        0 => (1, 2),
        1 => (0, 2),
        _ => STARTING_HAND,
    }
}

fn upsert_leader(rows: &mut Vec<LeaderRow>, candidate: LeaderRow) {
    if let Some(index) = rows.iter().position(|row| row.player == candidate.player) {
        rows.remove(index as u32);
    }
    // The existing rows are already sorted. Insert once, after exact ties.
    let rank = |row: &LeaderRow| {
        (
            row.best,
            core::cmp::Reverse(row.flags),
            core::cmp::Reverse(row.quetzals),
        )
    };
    let index = rows.iter().position(|row| rank(&candidate) < rank(&row));
    rows.insert(index.map_or(rows.len(), |i| i as u32), candidate);
    if rows.len() > LEADERBOARD_LIMIT {
        rows.pop_back();
    }
}
