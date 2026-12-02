//! Storage and TTL: what lives, for how long, and why.
//!
//! | Data            | Storage    | Why                                                   |
//! |-----------------|------------|-------------------------------------------------------|
//! | Climb(player)   | temporary  | Only matters during a session; nobody needs it later. |
//! | Flags(player)   | persistent | The player's record; worth keeping while they play.   |
//! | Best(player)    | persistent | The fewest turns the player took to reach the summit. |
//! | TotalSummits    | instance   | Shared counter; lives as long as the contract.        |
//!
//! Two clocks: `Climb.expires_ledger` is the game rule ("you came down the
//! mountain") and the contract checks it. The TTL is the network rule: it only
//! cleans up. Temporary data must never be the rule, because anyone can extend
//! a TTL.

use soroban_sdk::{contracttype, Address, Env};

use crate::types::Climb;

/// About one day of ledgers (~5 s per ledger).
pub const DAY_IN_LEDGERS: u32 = 17_280;

/// A climb stays valid for ~1 hour after the last turn. It matches the Testnet
/// minimum temporary TTL, so the entry lives as long as the rule needs and no more.
pub const CLIMB_WINDOW: u32 = 720;

/// Long-lived data is extended to ~30 days, at most once a day (when < 29 days remain).
pub const LONG_TTL_THRESHOLD: u32 = 29 * DAY_IN_LEDGERS;
pub const LONG_TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Climb(Address),
    Flags(Address),
    Best(Address),
    TotalSummits,
}

/// The player's climb if it is still valid; otherwise a fresh climb at camp 0.
pub fn live_climb(env: &Env, player: &Address) -> Climb {
    let key = DataKey::Climb(player.clone());
    match env.storage().temporary().get::<_, Climb>(&key) {
        Some(climb) if env.ledger().sequence() <= climb.expires_ledger => climb,
        _ => Climb {
            camp: 0,
            expires_ledger: 0,
            turns: 0,
        },
    }
}

/// Saves the climb with a new window and makes its TTL cover that window.
pub fn save_climb(env: &Env, player: &Address, camp: u32, turns: u32) -> u32 {
    let key = DataKey::Climb(player.clone());
    let expires_ledger = env.ledger().sequence() + CLIMB_WINDOW;
    env.storage().temporary().set(
        &key,
        &Climb {
            camp,
            expires_ledger,
            turns,
        },
    );
    env.storage()
        .temporary()
        .extend_ttl(&key, CLIMB_WINDOW, CLIMB_WINDOW);
    expires_ledger
}

pub fn clear_climb(env: &Env, player: &Address) {
    env.storage()
        .temporary()
        .remove(&DataKey::Climb(player.clone()));
}

pub fn flags(env: &Env, player: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Flags(player.clone()))
        .unwrap_or(0)
}

/// Plants one more flag for the player and keeps the record alive.
pub fn add_flag(env: &Env, player: &Address) -> u32 {
    let key = DataKey::Flags(player.clone());
    let flags = flags(env, player) + 1;
    env.storage().persistent().set(&key, &flags);
    extend_record(env, &key);
    flags
}

pub fn best(env: &Env, player: &Address) -> u32 {
    env.storage()
        .persistent()
        .get(&DataKey::Best(player.clone()))
        .unwrap_or(0)
}

pub fn record_best(env: &Env, player: &Address, turns: u32) -> u32 {
    let key = DataKey::Best(player.clone());
    let persistent = env.storage().persistent();
    let best = persistent
        .get::<_, u32>(&key)
        .map_or(turns, |previous| previous.min(turns));
    persistent.set(&key, &best);
    extend_record(env, &key);
    best
}

/// Playing keeps both player records alive if present.
pub fn touch_records(env: &Env, player: &Address) {
    for key in [
        DataKey::Flags(player.clone()),
        DataKey::Best(player.clone()),
    ] {
        if env.storage().persistent().has(&key) {
            extend_record(env, &key);
        }
    }
}

fn extend_record(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, LONG_TTL_THRESHOLD, LONG_TTL_EXTEND_TO);
}

pub fn total_summits(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::TotalSummits)
        .unwrap_or(0)
}

pub fn add_summit(env: &Env) {
    let total = total_summits(env) + 1;
    env.storage().instance().set(&DataKey::TotalSummits, &total);
}

/// Extends the instance (and with it the contract code) on every turn.
pub fn touch_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(LONG_TTL_THRESHOLD, LONG_TTL_EXTEND_TO);
}
