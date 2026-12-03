use soroban_sdk::{contractevent, Address};

/// Published on every turn.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TurnPlayed {
    #[topic]
    pub player: Address,
    pub card: u32,
    pub rested: bool,
    pub roll: u32,
    pub landslide: bool,
    pub camp: u32,
    pub quetzal: bool,
}

/// Published when a player reaches the summit and plants a flag.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Summit {
    #[topic]
    pub player: Address,
    pub flags: u32,
    pub turns: u32,
    pub best: u32,
}

/// Published when a player chooses a flag style.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FlagSet {
    #[topic]
    pub player: Address,
    pub style: u32,
}
