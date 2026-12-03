//! Storage and TTL: what lives, for how long, and why.
//!
//! | Data            | Storage    | Why                                                   |
//! |-----------------|------------|-------------------------------------------------------|
//! | Climb(player)   | temporary  | Session state, plus one window to count a fall.       |
//! | Player(player)  | persistent | Long-lived player stats and flag style.              |
//! | Totals          | instance   | Shared turns and summits.                            |
//! | Leaderboard     | instance   | Bounded top-10 summit records.                       |
//!
//! Footprint invariant: every successful play reads AND writes Climb(player),
//! Player(player), and the contract instance (Totals and Leaderboard), regardless
//! of the roll. Removing a climb is a write; unchanged stats and leaderboard
//! are still set. Simulation and execution can roll differently. A summit-only
//! write caused the Testnet outside-footprint error on Flags.
//!
//! Two clocks: `Climb.expires_ledger` is the game rule ("you came down the
//! mountain") and the contract checks it. The TTL is the network rule: it only
//! cleans up. Temporary data must never be the rule, because anyone can extend
//! a TTL.

use soroban_sdk::{contracttype, Address, Env, Vec};

use crate::{
    types::{Climb, LeaderRow, PlayerStats, Totals},
    opening_hand,
};

/// About one day of ledgers (~5 s per ledger).
pub const DAY_IN_LEDGERS: u32 = 17_280;

/// A climb stays valid for ~1 hour after the last turn.
pub const CLIMB_WINDOW: u32 = 720;
// Keep an expired climb readable for one more window so the next play can
// count its fall before restarting it. Once the network deletes it, it is gone.
const CLIMB_TTL: u32 = 2 * CLIMB_WINDOW;

/// Long-lived data is extended to ~30 days, at most once a day (when < 29 days remain).
pub const LONG_TTL_THRESHOLD: u32 = 29 * DAY_IN_LEDGERS;
pub const LONG_TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Climb(Address),
    Player(Address),
    Totals,
    Leaderboard,
}

/// The player's climb if it is still valid; otherwise a fresh climb at camp 0.
pub fn live_climb(env: &Env, player: &Address) -> (Climb, bool) {
    let key = DataKey::Climb(player.clone());
    match env.storage().temporary().get::<_, Climb>(&key) {
        Some(climb) if env.ledger().sequence() <= climb.expires_ledger => (climb, false),
        stored => {
            let stats = self::player(env, player);
            (
                Climb {
                    camp: 0,
                    expires_ledger: 0,
                    turns: 0,
                    // Expiry replaces the hand before the next play.
                    plays: stats.plays + u64::from(stored.is_some()),
                    hand: opening_hand(env, player, stats.flags),
                    guide: false,
                    boots: 0,
                    erased: false,
                },
                stored.is_some(),
            )
        }
    }
}

/// Saves the climb with a new window and makes its TTL cover that window.
pub fn save_climb(env: &Env, player: &Address, climb: &mut Climb) {
    let key = DataKey::Climb(player.clone());
    climb.expires_ledger = env.ledger().sequence() + CLIMB_WINDOW;
    env.storage().temporary().set(&key, climb);
    env.storage().temporary().extend_ttl(&key, CLIMB_TTL, CLIMB_TTL);
}

pub fn clear_climb(env: &Env, player: &Address) {
    env.storage()
        .temporary()
        .remove(&DataKey::Climb(player.clone()));
}

pub fn player(env: &Env, player: &Address) -> PlayerStats {
    env.storage()
        .persistent()
        .get(&DataKey::Player(player.clone()))
        .unwrap_or_default()
}

pub fn save_player(env: &Env, player: &Address, stats: &PlayerStats) {
    let key = DataKey::Player(player.clone());
    let persistent = env.storage().persistent();
    // The unconditional write intentionally creates a record on the first play.
    persistent.set(&key, stats);
    persistent.extend_ttl(&key, LONG_TTL_THRESHOLD, LONG_TTL_EXTEND_TO);
}

pub fn totals(env: &Env) -> Totals {
    env.storage()
        .instance()
        .get(&DataKey::Totals)
        .unwrap_or_default()
}

pub fn save_totals(env: &Env, totals: &Totals) {
    env.storage().instance().set(&DataKey::Totals, totals);
}

pub fn leaderboard(env: &Env) -> Vec<LeaderRow> {
    env.storage()
        .instance()
        .get(&DataKey::Leaderboard)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn save_leaderboard(env: &Env, rows: &Vec<LeaderRow>) {
    env.storage().instance().set(&DataKey::Leaderboard, rows);
}

/// Extends the instance (and with it the contract code) on every turn.
pub fn touch_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(LONG_TTL_THRESHOLD, LONG_TTL_EXTEND_TO);
}
