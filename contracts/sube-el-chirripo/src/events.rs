use soroban_sdk::{contractevent, Address};

/// Published on every turn.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TurnPlayed {
    #[topic]
    pub player: Address,
    pub trail: u32,
    pub landslide: u32,
    pub camp: u32,
}

/// Published when a player reaches the summit and plants a flag.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Summit {
    #[topic]
    pub player: Address,
    pub flags: u32,
}
