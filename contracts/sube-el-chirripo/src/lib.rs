#![no_std]
//! Sube el Chirripó: climb from San Gerardo (camp 0) to the summit (camp 6).
//! Each turn the player picks one of three trails with different gains and risks.

mod errors;
mod events;
mod storage;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, Address, Env};

pub use errors::Error;
use events::{Summit, TurnPlayed};
pub use types::{Climb, Turn};

/// Number of trails to pick from (0, 1, 2).
pub const TRAILS: u32 = 3;
/// Camp 6 is the summit (3821 m).
pub const SUMMIT_CAMP: u32 = 6;

// Indexed by trail: (camp gain, landslide threshold, camp loss on landslide).
const TRAIL_RULES: [(u32, u32, u32); TRAILS as usize] = [(1, 1, 0), (2, 2, 0), (3, 3, 1)];

#[contract]
pub struct SubeElChirripo;

#[contractimpl]
impl SubeElChirripo {
    /// Plays one turn on `trail` (0, 1 or 2).
    pub fn play(env: Env, player: Address, trail: u32) -> Result<Turn, Error> {
        player.require_auth();
        let &(gain, threshold, penalty) =
            TRAIL_RULES.get(trail as usize).ok_or(Error::InvalidTrail)?;

        storage::touch_instance(&env);
        storage::touch_records(&env, &player);

        let climb = storage::live_climb(&env, &player);
        let camp_before = climb.camp;
        let turns = climb.turns + 1;

        // Fine for a game with no stakes; never for secrets or money.
        let roll = env.prng().gen_range::<u64>(1..=6) as u32;
        let landslide = roll <= threshold;
        let camp = if landslide {
            camp_before.saturating_sub(penalty)
        } else {
            (camp_before + gain).min(SUMMIT_CAMP)
        };

        TurnPlayed {
            player: player.clone(),
            trail,
            roll,
            landslide,
            camp,
        }
        .publish(&env);

        let summit = camp == SUMMIT_CAMP;
        let (expires_ledger, flags, best) = if summit {
            storage::clear_climb(&env, &player);
            storage::add_summit(&env);
            let flags = storage::add_flag(&env, &player);
            let best = storage::record_best(&env, &player, turns);
            Summit {
                player,
                flags,
                turns,
                best,
            }
            .publish(&env);
            (0, flags, best)
        } else {
            (
                storage::save_climb(&env, &player, camp, turns),
                storage::flags(&env, &player),
                storage::best(&env, &player),
            )
        };

        Ok(Turn {
            trail,
            roll,
            landslide,
            camp_before,
            camp,
            expires_ledger,
            turns,
            summit,
            flags,
            best,
        })
    }

    /// The player's current climb (camp 0 if none or expired).
    pub fn climb(env: Env, player: Address) -> Climb {
        storage::live_climb(&env, &player)
    }

    /// Flags the player has planted on the summit.
    pub fn flags(env: Env, player: Address) -> u32 {
        storage::flags(&env, &player)
    }

    /// Fewest turns the player took to reach the summit (0 if none).
    pub fn best(env: Env, player: Address) -> u32 {
        storage::best(&env, &player)
    }

    /// Summits reached by all players.
    pub fn total_summits(env: Env) -> u32 {
        storage::total_summits(&env)
    }
}
