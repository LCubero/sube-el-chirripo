#![no_std]
//! Sube el Chirripó: climb from San Gerardo (step 0) to the summit (step 12).

mod errors;
mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, Address, Env, String, Vec};

pub use errors::Error;
use events::{FlagSet, Summit, TurnPlayed};
pub use types::{Climb, LeaderRow, PlayerStats, Totals, Turn};

const LEADERBOARD_LIMIT: u32 = 10;
const FLAG_STYLES: u32 = 6;

/// Number of trails to pick from (0, 1, 2).
pub const TRAILS: u32 = 3;
pub const CAMP_CARD: u32 = TRAILS;
const GUIDE: u32 = 4;
const ERASE: u32 = 5;
const BOOTS: u32 = 6;
pub const SUMMIT_CAMP: u32 = 12;
const WEIGHTS: [u64; 7] = [10, 34, 26, 21, 3, 3, 3];
type Hand = (u32, u32, u32);

// Indexed by trail: (camp gain, landslide threshold, camp loss on landslide).
const TRAIL_RULES: [(u32, u32, u32); TRAILS as usize] = [(1, 1, 0), (2, 2, 0), (3, 3, 1)];

#[contract]
pub struct SubeElChirripo;

#[contractimpl]
impl SubeElChirripo {
    /// Plays one card if `expected` matches the current hand's `rev`, an opaque, strictly increasing hand revision that also advances on expiry and abandon (not a play count).
    pub fn play(env: Env, player: Address, card: u32, expected: u64) -> Result<Turn, Error> {
        player.require_auth();
        if card > BOOTS {
            return Err(Error::InvalidTrail);
        }

        let mut stats = storage::player(&env, &player);
        let (mut climb, fell) = storage::live_climb(&env, &player);
        if expected != climb.rev {
            return Err(Error::StaleTurn);
        }
        if !contains(climb.hand, card) {
            return Err(Error::CardNotInHand);
        }
        let camp_before = climb.camp;
        let rested = card == CAMP_CARD;
        let costs_turn = card != GUIDE && card != ERASE;
        let boot_gain = u32::from(climb.boots > 0);
        if costs_turn {
            climb.turns += 1;
            climb.boots = climb.boots.saturating_sub(1);
        }

        let mut roll = 0;
        let mut landslide = false;
        let mut quetzal = false;
        let mut shiny = false;
        match card {
            GUIDE => climb.guide = true,
            ERASE => {
                climb.erased = true;
                climb.turns = climb.turns.saturating_sub(1);
            }
            BOOTS => climb.boots = 3,
            CAMP_CARD => (),
            _ => {
                let (gain, threshold, penalty) = TRAIL_RULES[card as usize];
                // Game randomness only; never for secrets or money.
                roll = env.prng().gen_range::<u64>(1..=6) as u32;
                landslide = !climb.guide && roll <= threshold;
                climb.guide = false;
                if landslide {
                    climb.camp = camp_before.saturating_sub(penalty);
                } else {
                    climb.camp = (camp_before + gain + boot_gain).min(SUMMIT_CAMP);
                    // One draw preserves 1/20 sightings, with 1/200 of them shiny.
                    let sighting = env.prng().gen_range::<u64>(1..=4_000);
                    quetzal = sighting <= 200;
                    shiny = sighting == 1;
                }
            }
        }
        let camp = climb.camp;
        let turns = climb.turns;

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

        stats.rev = climb.rev + 1;
        climb.rev = stats.rev;
        let mut totals = storage::totals(&env);
        let mut rows = storage::leaderboard(&env);
        stats.quetzals += u32::from(quetzal);
        stats.shinies += u32::from(shiny);
        stats.turns_total += u64::from(costs_turn);
        stats.guides += u64::from(card == GUIDE);
        stats.erases += u64::from(card == ERASE);
        stats.boots += u64::from(card == BOOTS);
        stats.landslides += u64::from(landslide);
        stats.rests += u64::from(rested);
        stats.falls += u64::from(fell);
        totals.turns += u64::from(costs_turn);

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
                    nick: nick_or_empty(&env, &stats),
                },
            );
            Summit {
                player: player.clone(),
                flags: stats.flags,
                turns,
                best: stats.best,
            }
            .publish(&env);
            (0, opening_hand(&env, &player, stats.flags))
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
                        nick: nick_or_empty(&env, &stats),
                    },
                );
            }
            climb.hand = deal_hand(&env, &climb);
            storage::save_climb(&env, &player, &mut climb);
            (climb.expires_ledger, climb.hand)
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
            shiny,
            quetzals: stats.quetzals,
        })
    }

    /// Ends a live climb without changing the opening hand or record.
    pub fn abandon(env: Env, player: Address) {
        player.require_auth();
        if storage::live_climb(&env, &player).0.expires_ledger == 0 {
            return;
        }
        storage::clear_climb(&env, &player);
        let mut stats = storage::player(&env, &player);
        stats.falls += 1;
        // Invalidate signatures for the hand being discarded.
        stats.rev += 1;
        storage::save_player(&env, &player, &stats);
        storage::touch_instance(&env);
    }

    /// The player's current climb (camp 0 if none or expired).
    pub fn climb(env: Env, player: Address) -> Climb {
        storage::live_climb(&env, &player).0
    }

    /// The player's record (all zeros if none).
    pub fn player(env: Env, player: Address) -> PlayerStats {
        let mut stats = storage::player(&env, &player);
        stats.rev = storage::live_climb(&env, &player).0.rev;
        stats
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

    pub fn get_nick(env: Env, player: Address) -> String {
        nick_or_empty(&env, &storage::player(&env, &player))
    }

    pub fn set_nick(env: Env, player: Address, nick: String) -> Result<(), Error> {
        player.require_auth();
        // Copy one byte at a time through Bytes so padding is not limited by a stack buffer.
        let bytes = nick.to_bytes();
        let mut clean = [0; 16];
        let mut len = 0;
        let mut spaces = 0;
        for byte in bytes.iter() {
            if byte == b' ' {
                spaces += u32::from(len != 0);
                continue;
            }
            if !(byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
                || len as u32 + spaces >= 16
            {
                return Err(Error::InvalidNick);
            }
            clean[len..len + spaces as usize].fill(b' ');
            len += spaces as usize;
            clean[len] = byte;
            len += 1;
            spaces = 0;
        }
        if len < 3 {
            return Err(Error::InvalidNick);
        }
        let nick = String::from_bytes(&env, &clean[..len]);
        let mut stats = storage::player(&env, &player);
        stats.nick = Some(nick.clone());
        storage::save_player(&env, &player, &stats);

        let mut rows = storage::leaderboard(&env);
        if let Some(index) = rows.iter().position(|row| row.player == player) {
            let mut row = rows.get_unchecked(index as u32);
            row.nick = nick;
            rows.set(index as u32, row);
        }
        storage::save_leaderboard(&env, &rows);
        storage::touch_instance(&env);
        Ok(())
    }

    pub fn clear_nick(env: Env, player: Address) {
        player.require_auth();
        let mut stats = storage::player(&env, &player);
        if stats.nick.is_none() {
            return;
        }
        stats.nick = None;
        storage::save_player(&env, &player, &stats);

        let mut rows = storage::leaderboard(&env);
        if let Some(index) = rows.iter().position(|row| row.player == player) {
            let mut row = rows.get_unchecked(index as u32);
            row.nick = String::from_str(&env, "");
            rows.set(index as u32, row);
            storage::save_leaderboard(&env, &rows);
        }
        storage::touch_instance(&env);
    }
}

fn nick_or_empty(env: &Env, stats: &PlayerStats) -> String {
    stats.nick.clone().unwrap_or_else(|| String::from_str(env, ""))
}

fn contains(hand: Hand, card: u32) -> bool {
    hand.0 == card || hand.1 == card || hand.2 == card
}

fn opening_hand(env: &Env, player: &Address, flags: u32) -> Hand {
    use soroban_sdk::xdr::ToXdr;

    // The summit count changes the seed after a summit, but not after expiry.
    let mut seed = env.crypto().sha256(&(player.clone(), flags).to_xdr(env)).to_array();
    let mut offset = 0;
    let mut weights = WEIGHTS;
    weights[GUIDE as usize..].fill(0);
    draw_hand(weights, |total| loop {
        if offset == seed.len() {
            seed = env.crypto().sha256(&soroban_sdk::Bytes::from_array(env, &seed)).to_array();
            offset = 0;
        }
        let ticket = u64::from(seed[offset]);
        offset += 1;
        if ticket < 256 / total * total {
            return ticket % total;
        }
    })
}

fn deal_hand(env: &Env, climb: &Climb) -> Hand {
    let mut weights = WEIGHTS;
    for (card, active) in [(GUIDE, climb.guide), (ERASE, climb.erased), (BOOTS, climb.boots > 0)] {
        if active || contains(climb.hand, card) {
            weights[card as usize] = 0;
        }
    }
    draw_hand(weights, |total| env.prng().gen_range::<u64>(0..=total - 1))
}

fn draw_hand(mut weights: [u64; 7], mut ticket: impl FnMut(u64) -> u64) -> Hand {
    let mut hand = [0; 3];
    for card in &mut hand {
        let mut remaining = ticket(weights.iter().sum());
        for (i, weight) in weights.iter_mut().enumerate() {
            if remaining < *weight {
                *card = i as u32;
                *weight = 0;
                break;
            }
            remaining -= *weight;
        }
    }
    (hand[0], hand[1], hand[2])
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
