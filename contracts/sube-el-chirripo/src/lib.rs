#![no_std]
//! Sube el Chirripó: climb from San Gerardo (camp 0) to the summit (camp 6).
//! Each turn the player picks one of three trails; one of them has a landslide.
//! A safe trail climbs one camp, the landslide keeps you where you are.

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

#[contract]
pub struct SubeElChirripo;

#[contractimpl]
impl SubeElChirripo {
    /// Plays one turn on `trail` (0, 1 or 2).
    pub fn play(env: Env, player: Address, trail: u32) -> Result<Turn, Error> {
        player.require_auth();
        if trail >= TRAILS {
            return Err(Error::InvalidTrail);
        }

        storage::touch_instance(&env);
        storage::touch_flags(&env, &player);

        // An expired climb reads as camp 0: you came down the mountain.
        let mut camp = storage::live_climb(&env, &player).camp;

        // Fine for a game with no stakes; never for secrets or money.
        let landslide = env.prng().gen_range::<u64>(0..=u64::from(TRAILS - 1)) as u32;
        let advanced = trail != landslide;
        if advanced {
            camp += 1;
        }

        TurnPlayed {
            player: player.clone(),
            trail,
            landslide,
            camp,
        }
        .publish(&env);

        if camp >= SUMMIT_CAMP {
            storage::clear_climb(&env, &player);
            storage::add_summit(&env);
            let flags = storage::add_flag(&env, &player);
            Summit {
                player: player.clone(),
                flags,
            }
            .publish(&env);
            return Ok(Turn {
                trail,
                landslide,
                advanced,
                camp: SUMMIT_CAMP,
                expires_ledger: 0,
                summit: true,
                flags,
            });
        }

        let expires_ledger = storage::save_climb(&env, &player, camp);
        Ok(Turn {
            trail,
            landslide,
            advanced,
            camp,
            expires_ledger,
            summit: false,
            flags: storage::flags(&env, &player),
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

    /// Summits reached by all players.
    pub fn total_summits(env: Env) -> u32 {
        storage::total_summits(&env)
    }
}
