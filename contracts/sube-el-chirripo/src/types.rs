use soroban_sdk::{contracttype, Address};

/// A player's climb in progress.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Climb {
    /// Current camp: 0 (San Gerardo) to 5 (Valle de los Conejos). 6 is the summit.
    pub camp: u32,
    /// Last ledger where this climb is still valid (the game rule, not the TTL).
    pub expires_ledger: u32,
    /// Turns played on this climb, including landslides.
    pub turns: u32,
}

/// Result of one turn, returned by `play`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Turn {
    /// Trail the player picked (0, 1 or 2).
    pub trail: u32,
    /// One six-sided die roll (1 through 6).
    pub roll: u32,
    pub landslide: bool,
    pub camp_before: u32,
    /// Camp after this turn (6 on a summit).
    pub camp: u32,
    /// Last ledger where the climb stays valid (0 on a summit).
    pub expires_ledger: u32,
    /// Turns played on this climb, including this turn.
    pub turns: u32,
    /// True when this turn reached the summit.
    pub summit: bool,
    /// Flags the player has planted on the summit.
    pub flags: u32,
    /// Fewest turns to reach the summit (0 if none).
    pub best: u32,
    pub quetzal: bool,
    pub quetzals: u32,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct PlayerStats {
    pub flags: u32,
    pub best: u32,
    pub quetzals: u32,
    pub flag_style: u32,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Totals {
    pub summits: u32,
    pub turns: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LeaderRow {
    pub player: Address,
    pub best: u32,
    pub flags: u32,
    pub quetzals: u32,
    pub flag_style: u32,
}
