#![cfg(test)]
extern crate std;

use soroban_sdk::{
    symbol_short,
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, AuthorizedFunction, AuthorizedInvocation, Ledger,
    },
    xdr::{ContractDataDurability, LedgerKey, ScVal},
    Address, Env, IntoVal,
};

use crate::storage::{DataKey, CLIMB_WINDOW, LONG_TTL_EXTEND_TO, LONG_TTL_THRESHOLD};
use crate::{
    Error, SubeElChirripo, SubeElChirripoClient, Turn, CAMP_CARD, SUMMIT_CAMP,
};

const MAX_PLAYS: u32 = 300;

fn setup<'a>() -> (Env, SubeElChirripoClient<'a>, Address) {
    let env = Env::new_with_config(soroban_sdk::testutils::EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.sequence_number = 100;
        li.min_temp_entry_ttl = 16;
        li.min_persistent_entry_ttl = 4_096;
        li.max_entry_ttl = 3_110_400;
    });
    let id = env.register(SubeElChirripo, ());
    let client = SubeElChirripoClient::new(&env, &id);
    let player = Address::generate(&env);
    (env, client, player)
}

fn cards(hand: (u32, u32, u32)) -> [u32; 3] {
    [hand.0, hand.1, hand.2]
}

fn play_preferred(client: &SubeElChirripoClient, player: &Address, preferred: u32) -> Turn {
    let hand = cards(client.climb(player).hand);
    let card = if hand.contains(&preferred) {
        preferred
    } else {
        *hand.iter().find(|&&card| card <= CAMP_CARD).unwrap_or(&hand[0])
    };
    client.play(player, &card, &client.climb(player).rev)
}

fn force_card(env: &Env, client: &SubeElChirripoClient, player: &Address, card: u32) {
    let mut climb = client.climb(player);
    if cards(climb.hand).contains(&card) {
        return;
    }
    climb.hand = (card, (card + 1) % 7, (card + 2) % 7);
    env.as_contract(&client.address, || {
        crate::storage::save_climb(env, player, &mut climb);
    });
}

fn play_until_summit(client: &SubeElChirripoClient, player: &Address, trail: u32) -> Turn {
    for _ in 1..=MAX_PLAYS {
        let turn = play_preferred(client, player, trail);
        if turn.summit {
            return turn;
        }
    }
    panic!("no summit in {MAX_PLAYS} plays");
}

#[test]
fn trail_rules_match_every_die_face() {
    for (trail, gain, threshold, penalty) in [(0, 1, 1, 0), (1, 2, 2, 0), (2, 3, 3, 1)] {
        let (_env, client, player) = setup();
        let mut faces = [false; 6];
        let mut saw_penalty_above_zero = false;
        let mut saw_clamped_gain = false;
        for _ in 0..MAX_PLAYS {
            let before = client.climb(&player);
            let turn = play_preferred(&client, &player, trail);
            if turn.card != trail {
                continue;
            }
            assert_eq!(turn.card, trail);
            assert!((1..=6).contains(&turn.roll));
            faces[(turn.roll - 1) as usize] = true;
            let landslide = turn.roll <= threshold;
            let camp = if landslide {
                saw_penalty_above_zero |= penalty > 0 && before.camp > 0;
                before.camp.saturating_sub(penalty)
            } else {
                saw_clamped_gain |= before.camp + gain > SUMMIT_CAMP;
                (before.camp + gain).min(SUMMIT_CAMP)
            };
            assert_eq!(turn.landslide, landslide);
            assert_eq!(turn.camp_before, before.camp);
            assert_eq!(turn.camp, camp);
            assert_eq!(turn.turns, before.turns + 1);
            assert_eq!(turn.summit, camp == SUMMIT_CAMP);
            let after = client.climb(&player);
            if turn.summit {
                assert_eq!((after.camp, after.expires_ledger, after.turns), (0, 0, 0));
            } else {
                assert_eq!(
                    (after.camp, after.expires_ledger, after.turns),
                    (camp, turn.expires_ledger, turn.turns)
                );
            }
        }
        assert!(faces.into_iter().all(|seen| seen));
        if trail == 2 {
            assert!(saw_penalty_above_zero);
            assert!(saw_clamped_gain);
        }
    }
}

#[test]
fn atajo_landslide_at_base_stays_at_base() {
    let (env, client, player) = setup();
    for _ in 0..MAX_PLAYS {
        force_card(&env, &client, &player, 2);
        let turn = client.play(&player, &2, &client.climb(&player).rev);
        if turn.card != 2 {
            continue;
        }
        if turn.camp_before == 0 && turn.roll <= 3 {
            assert!(turn.landslide);
            assert_eq!(turn.camp, 0);
            return;
        }
    }
    panic!("no Atajo landslide at base");
}

#[test]
fn stale_turn_is_rejected_even_if_the_card_is_still_available() {
    let (env, client, player) = setup();
    force_card(&env, &client, &player, CAMP_CARD);
    client.play(&player, &CAMP_CARD, &0);
    force_card(&env, &client, &player, CAMP_CARD);
    let before = env.to_ledger_snapshot();
    assert_eq!(client.try_play(&player, &CAMP_CARD, &0), Err(Ok(Error::StaleTurn)));
    assert_eq!(env.to_ledger_snapshot().ledger_entries, before.ledger_entries);
    let next = client.play(&player, &CAMP_CARD, &1);
    assert!(next.rested);
    assert_eq!(next.turns, 2);
}

#[test]
fn hand_revision_rejects_reuse_across_plays_and_climbs() {
    let (env, client, player) = setup();
    let play = |card| {
        force_card(&env, &client, &player, card);
        let expected = client.climb(&player).rev;
        let turn = client.play(&player, &card, &expected);
        assert_eq!(client.player(&player).rev, expected + 1);
        assert_eq!(client.climb(&player).rev, expected + 1);
        turn
    };
    let stale = |card, expected| {
        let before = env.to_ledger_snapshot();
        assert_eq!(client.try_play(&player, &card, &expected), Err(Ok(Error::StaleTurn)));
        assert_eq!(env.to_ledger_snapshot().ledger_entries, before.ledger_entries);
    };

    let opening = client.climb(&player);
    play(CAMP_CARD);
    assert_eq!(play(5).turns, opening.turns);
    force_card(&env, &client, &player, CAMP_CARD);
    stale(CAMP_CARD, opening.rev);

    let before_abandon = client.climb(&player).rev;
    client.abandon(&player);
    stale(opening.hand.0, before_abandon);
    play(CAMP_CARD);

    let mut climb = client.climb(&player);
    climb.camp = SUMMIT_CAMP - 1;
    climb.guide = true;
    env.as_contract(&client.address, || crate::storage::save_climb(&env, &player, &mut climb));
    assert!(play(0).summit);
    let after_summit = client.climb(&player);
    stale(after_summit.hand.0, after_summit.rev - 1);
    play(after_summit.hand.0);
}

#[test]
fn invalid_trail_is_rejected_and_changes_nothing() {
    let (_env, client, player) = setup();
    play_preferred(&client, &player, 0);
    let climb_before = client.climb(&player);

    assert_eq!(client.try_play(&player, &7, &client.climb(&player).rev), Err(Ok(Error::InvalidTrail)));
    assert_eq!(client.climb(&player), climb_before);
    assert_eq!(client.player(&player).flags, 0);
    assert_eq!(client.totals().summits, 0);
    assert_eq!(client.player(&player).best, 0);
}

#[test]
fn card_not_in_hand_changes_nothing() {
    let (_env, client, player) = setup();
    let assert_rejected = |card| {
        let before = (
            client.climb(&player),
            client.player(&player),
            client.totals(),
            client.leaderboard(),
        );
        assert_eq!(
            client.try_play(&player, &card, &client.climb(&player).rev),
            Err(Ok(Error::CardNotInHand))
        );
        assert_eq!(
            (
                client.climb(&player),
                client.player(&player),
                client.totals(),
                client.leaderboard()
            ),
            before
        );
    };
    assert_rejected(5);
    let turn = play_preferred(&client, &player, 0);
    for card in (0..=6).filter(|c| !cards(turn.hand).contains(c)) {
        assert_rejected(card);
    }
}

#[test]
fn acampar_renews_the_window_and_deals_without_rolling() {
    let (env, client, player) = setup();
    let advanced = (0..MAX_PLAYS)
        .map(|_| {
            let climb = client.climb(&player);
            client.play(&player, &climb.hand.0, &climb.rev)
        })
        .find(|turn| turn.camp > 0)
        .expect("trail cards never advanced the climb");
    assert!(!advanced.summit);
    let before = client.climb(&player);
    assert_eq!(before.camp, advanced.camp);
    force_card(&env, &client, &player, CAMP_CARD);
    env.ledger().set_sequence_number(env.ledger().sequence() + 1);
    let stats = client.player(&player);
    let turn = client.play(&player, &CAMP_CARD, &client.climb(&player).rev);
    let after = client.climb(&player);
    assert!(turn.rested);
    assert_eq!(turn.roll, 0);
    assert!(!turn.landslide && !turn.quetzal && !turn.summit);
    assert_eq!((after.camp, after.turns), (before.camp, before.turns + 1));
    assert_eq!(after.expires_ledger, env.ledger().sequence() + CLIMB_WINDOW);
    assert!(after.expires_ledger > before.expires_ledger);
    assert_eq!(after.hand, turn.hand);
    assert_eq!(client.player(&player).rests, stats.rests + 1);
    assert_eq!(client.player(&player).turns_total, stats.turns_total + 1);
}

#[test]
fn dealt_hands_are_weighted_distinct_and_exclude_repeated_bonuses() {
    assert_eq!(crate::WEIGHTS, [10, 34, 26, 21, 3, 3, 3]);
    assert_eq!(crate::draw_hand(crate::WEIGHTS, |total| total - 1), (6, 5, 4));
    for (ticket, expected) in [(9, 0), (10, 1), (43, 1), (44, 2), (69, 2), (70, 3), (90, 3), (91, 4), (94, 5), (97, 6)] {
        let mut next = Some(ticket);
        assert_eq!(crate::draw_hand(crate::WEIGHTS, |_| next.take().unwrap_or(0)).0, expected);
    }
    let (_env, client, player) = setup();
    let mut seen = [false; 7];
    let mut without_camp = false;
    for _ in 0..MAX_PLAYS {
        let before = cards(client.climb(&player).hand);
        let turn = play_preferred(&client, &player, 1);
        let [a, b, c] = cards(turn.hand);
        assert!(a != b && a != c && b != c);
        for card in [a, b, c] {
            seen[card as usize] = true;
            assert!(card < 4 || !before.contains(&card));
        }
        without_camp |= ![a, b, c].contains(&CAMP_CARD);
        assert_eq!(client.climb(&player).hand, turn.hand);
    }
    assert!(seen.into_iter().all(|seen| seen) && without_camp);
}

#[test]
fn cumulative_stats_count_turns_landslides_and_rests() {
    let (_env, client, player) = setup();
    let (mut paid, mut landslides, mut rests, mut guides, mut erases, mut boots) = (0, 0, 0, 0, 0, 0);
    for i in 0..MAX_PLAYS {
        let card = cards(client.climb(&player).hand)[(i % 3) as usize];
        let turn = client.play(&player, &card, &client.climb(&player).rev);
        paid += u64::from(card != 4 && card != 5);
        landslides += u64::from(turn.landslide);
        rests += u64::from(card == CAMP_CARD);
        guides += u64::from(card == 4);
        erases += u64::from(card == 5);
        boots += u64::from(card == 6);
        let stats = client.player(&player);
        assert_eq!((stats.turns_total, stats.landslides, stats.rests, stats.falls), (paid, landslides, rests, 0));
        assert_eq!((stats.guides, stats.erases, stats.boots), (guides, erases, boots));
        assert_eq!(client.totals().turns, paid);
    }
    assert!(landslides > 0 && rests > 0 && guides > 0 && erases > 0 && boots > 0);
}

#[test]
fn play_requires_player_auth() {
    let (env, client, player) = setup();
    let card = client.climb(&player).hand.0;
    client.play(&player, &card, &client.climb(&player).rev);

    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    symbol_short!("play"),
                    (player.clone(), card, 0u64).into_val(&env),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

#[test]
fn expiry_rejects_the_live_revision_even_for_a_shared_card() {
    let (env, client, player) = setup();
    let opening = client.climb(&player).hand;
    let turn = play_preferred(&client, &player, 0);
    env.ledger().set_sequence_number(turn.expires_ledger);
    let live = client.climb(&player);
    let card = cards(live.hand).into_iter().find(|card| cards(opening).contains(card)).unwrap();

    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    assert!(cards(client.climb(&player).hand).contains(&card));
    let before = env.to_ledger_snapshot();
    assert_eq!(client.try_play(&player, &card, &live.rev), Err(Ok(Error::StaleTurn)));
    assert_eq!(env.to_ledger_snapshot().ledger_entries, before.ledger_entries);
}

#[test]
fn expiry_resets_hand_and_counts_one_fall() {
    let (env, client, player) = setup();
    let opening = client.climb(&player).hand;
    assert_eq!(client.climb(&player).hand, opening);
    assert!(cards(opening).iter().all(|&card| card <= CAMP_CARD));
    let turn = (0..MAX_PLAYS)
        .map(|_| play_preferred(&client, &player, 0))
        .find(|turn| turn.camp > 0)
        .expect("Seguro never advanced");
    assert_eq!(turn.expires_ledger, env.ledger().sequence() + CLIMB_WINDOW);

    // Last valid ledger: the climb is still there.
    env.ledger().set_sequence_number(turn.expires_ledger);
    let live = client.climb(&player);
    assert_eq!((live.camp, live.turns), (turn.camp, turn.turns));
    let live_stats = client.player(&player);

    // One ledger later the entry is still stored, but the game rule says
    // you came down the mountain.
    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    let expired = client.climb(&player);
    assert_eq!(
        (expired.camp, expired.expires_ledger, expired.turns),
        (0, 0, 0)
    );
    assert_eq!(expired.hand, opening);
    assert_eq!(client.player(&player).falls, 0);
    assert_eq!(client.try_play(&player, &4, &client.climb(&player).rev), Err(Ok(Error::CardNotInHand)));
    assert_eq!(client.player(&player).falls, 0);
    assert_eq!(expired.rev, live.rev + 1);
    let expired_stats = client.player(&player);
    assert_eq!(expired_stats.rev, expired.rev);
    assert_eq!(expired_stats.turns_total, live_stats.turns_total);
    let next = client.play(&player, &expired.hand.0, &expired.rev);
    assert_eq!(client.climb(&player).rev, expired.rev + 1);
    assert_eq!(client.player(&player).rev, expired.rev + 1);
    assert_eq!(next.camp_before, 0);
    assert!(next.camp <= 3);
    assert_eq!(next.turns, 1);
    assert_eq!(client.player(&player).falls, 1);
    play_preferred(&client, &player, CAMP_CARD);
    assert_eq!(client.player(&player).falls, 1);
}

#[test]
fn temporary_climb_is_deleted_after_its_ttl() {
    let (env, client, player) = setup();
    let turn = play_preferred(&client, &player, 0);
    let snapshot = env.to_ledger_snapshot();
    let expiry = snapshot
        .ledger_entries
        .iter()
        .find_map(|(key, entry)| match key.as_ref() {
            LedgerKey::ContractData(data)
                if data.durability == ContractDataDurability::Temporary
                    && matches!(data.key, ScVal::Vec(_)) =>
            {
                entry.1
            }
            _ => None,
        });
    assert_eq!(expiry, Some(turn.expires_ledger + CLIMB_WINDOW));

    env.ledger()
        .set_sequence_number(turn.expires_ledger + CLIMB_WINDOW + 1);
    assert_eq!(client.climb(&player).camp, 0);
    play_preferred(&client, &player, CAMP_CARD);
    assert_eq!(client.player(&player).falls, 0);
}

#[test]
fn summit_updates_counters_and_keeps_the_fastest_climb() {
    let (env, client, player) = setup();
    assert_eq!(client.player(&player).best, 0);
    // Start with a deliberately slow climb so the record can improve.
    for _ in 0..12 {
        play_preferred(&client, &player, CAMP_CARD);
    }
    let first = play_until_summit(&client, &player, 1);
    assert_eq!(first.camp, SUMMIT_CAMP);
    assert_eq!(first.expires_ledger, 0);
    assert_eq!(first.flags, 1);
    assert_eq!(client.player(&player).flags, 1);
    assert_eq!(client.totals().summits, 1);
    assert_eq!(first.best, first.turns);
    assert_eq!(client.player(&player).best, first.turns);
    let climb = client.climb(&player);
    assert_eq!((climb.camp, climb.expires_ledger, climb.turns), (0, 0, 0));
    let snapshot = env.to_ledger_snapshot();
    let instance_expiry =
        snapshot
            .ledger_entries
            .iter()
            .find_map(|(key, entry)| match key.as_ref() {
                LedgerKey::ContractData(data) if data.key == ScVal::LedgerKeyContractInstance => {
                    entry.1
                }
                _ => None,
            });
    assert!(instance_expiry.unwrap() >= env.ledger().sequence() + LONG_TTL_THRESHOLD);

    assert_eq!(first.hand, climb.hand);
    assert!(cards(climb.hand).iter().all(|&card| card <= CAMP_CARD));
    let mut best = first.best;
    let mut saw_slower = false;
    let mut saw_faster = false;
    for _ in 0..40 {
        // Favor Atajo and verify that a slower climb cannot replace the record.
        let turn = play_until_summit(&client, &player, 2);
        saw_slower |= turn.turns > best;
        saw_faster |= turn.turns < best;
        best = best.min(turn.turns);
        assert_eq!(turn.best, best);
        assert_eq!(client.player(&player).best, best);
    }
    assert!(saw_slower && saw_faster);
}

#[test]
fn play_changes_the_same_ledger_keys_on_rest_trail_and_summit() {
    let (env, client, player) = setup();
    // Compare ledger entries around public calls, including deletion on summit.
    let play_and_changed_keys = |card| {
        let before = env.to_ledger_snapshot();
        let turn = client.play(&player, &card, &client.climb(&player).rev);
        let after = env.to_ledger_snapshot();
        let mut changed = std::collections::BTreeSet::new();
        for (key, entry) in &before.ledger_entries {
            if !after
                .ledger_entries
                .iter()
                .any(|(k, e)| k == key && e == entry)
            {
                changed.insert(key.clone());
            }
        }
        for (key, entry) in &after.ledger_entries {
            if !before
                .ledger_entries
                .iter()
                .any(|(k, e)| k == key && e == entry)
            {
                changed.insert(key.clone());
            }
        }
        // Mocked authorization creates a nonce entry for each invocation.
        changed.retain(|key| {
            !matches!(key.as_ref(), LedgerKey::ContractData(data) if matches!(data.key, ScVal::LedgerKeyNonce(_)))
        });
        (turn, changed)
    };
    play_preferred(&client, &player, CAMP_CARD);
    let player_key = DataKey::Player(player.clone());
    let ttls = || {
        env.as_contract(&client.address, || {
            (
                env.storage().persistent().get_ttl(&player_key),
                env.storage().instance().get_ttl(),
            )
        })
    };
    for preferred in [CAMP_CARD, 0] {
        // Seed this case independently so a missing renewal fails after the play,
        // not because the initial Player entry expired before it could be tested.
        env.as_contract(&client.address, || {
            env.storage().persistent().extend_ttl(
                &player_key,
                LONG_TTL_EXTEND_TO,
                LONG_TTL_EXTEND_TO,
            );
            env.storage()
                .instance()
                .extend_ttl(LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO);
        });
        let elapsed = LONG_TTL_EXTEND_TO - LONG_TTL_THRESHOLD + 1;
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + elapsed);
        let below_threshold = LONG_TTL_THRESHOLD - 1;
        assert_eq!(ttls(), (below_threshold, below_threshold));
        let turn = play_preferred(&client, &player, preferred);
        assert_eq!(
            ttls(),
            (LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO),
            "Player and instance TTL must renew on card {}", turn.card
        );
    }

    // Compare footprints without contract-code TTL renewal in the snapshot diffs.
    force_card(&env, &client, &player, CAMP_CARD);
    let (rest, keys) = play_and_changed_keys(CAMP_CARD);
    assert!(rest.rested);
    assert_eq!(keys.len(), 3, "changed keys: {keys:#?}");
    let mut saw_trail = false;
    for _ in 0..MAX_PLAYS {
        let card = cards(client.climb(&player).hand).into_iter().find(|&c| c < CAMP_CARD).unwrap_or_else(|| {
            force_card(&env, &client, &player, 0);
            0
        });
        let (turn, changed) = play_and_changed_keys(card);
        assert!(!turn.rested);
        assert_eq!(changed, keys);
        if turn.summit {
            assert!(saw_trail);
            return;
        }
        saw_trail = true;
    }
    panic!("no summit");
}

#[test]
fn each_player_keeps_their_own_record() {
    let (env, client, alice) = setup();
    let bob = Address::generate(&env);

    let alice_summit = play_until_summit(&client, &alice, 1);
    assert_eq!(client.player(&alice).best, alice_summit.turns);
    assert_eq!(client.player(&bob).best, 0);
    assert_eq!(client.player(&bob).flags, 0);

    let bob_summit = play_until_summit(&client, &bob, 0);
    assert_eq!(client.player(&bob).best, bob_summit.turns);
    assert_eq!(client.player(&alice).best, alice_summit.turns);
    assert_eq!(client.player(&alice).flags, 1);
    assert_eq!(client.player(&bob).flags, 1);
    assert_eq!(client.totals().summits, 2);
}

#[test]
fn quetzals_only_on_safe_turns_and_counted() {
    let (_env, client, player) = setup();
    let mut count = 0;
    let mut saw_landslide = false;
    for _ in 0..MAX_PLAYS {
        let turn = play_preferred(&client, &player, 2);
        saw_landslide |= turn.landslide;
        assert!(!turn.quetzal || (!turn.landslide && turn.card < CAMP_CARD));
        assert!(!turn.shiny || turn.quetzal);
        count += u32::from(turn.quetzal);
        assert_eq!(turn.quetzals, count);
        assert_eq!(client.player(&player).quetzals, count);
    }
    assert!(saw_landslide && count > 0);
}

#[test]
fn shiny_counts_as_a_quetzal_without_changing_record_or_ranking_rules() {
    let (env, client, player) = setup();
    play_until_summit(&client, &player, 1);
    force_card(&env, &client, &player, 0);
    let mut climb = client.climb(&player);
    climb.guide = true;
    let before = client.player(&player);
    let mut rows = client.leaderboard();
    let mut row = rows.get(0).unwrap();
    row.quetzals += 1;
    rows.set(0, row);

    let turn = env.as_contract(&client.address, || {
        crate::storage::save_climb(&env, &player, &mut climb);
        // Pin the host draw without relying on a rare sighting during normal play.
        for value in 0..=u16::MAX {
            let [a, b] = value.to_le_bytes();
            let mut bytes = [0; 32];
            bytes[..2].copy_from_slice(&[a, b]);
            let seed = soroban_sdk::Bytes::from_array(&env, &bytes);
            env.prng().seed(seed.clone());
            env.prng().gen_range::<u64>(1..=6);
            if env.prng().gen_range::<u64>(1..=4_000) == 1 {
                env.prng().seed(seed);
                return SubeElChirripo::play(env.clone(), player.clone(), 0, climb.rev).unwrap();
            }
        }
        panic!("no deterministic shiny draw");
    });

    assert!(turn.shiny && turn.quetzal && !turn.summit);
    let after = client.player(&player);
    assert_eq!(after.shinies, before.shinies + 1);
    assert_eq!(after.quetzals, before.quetzals + 1);
    assert_eq!((after.best, after.flags), (before.best, before.flags));
    assert_eq!(client.leaderboard(), rows);
}

#[test]
fn leaderboard_orders_caps_and_updates_rows() {
    let (env, client, first) = setup();
    let mut players = std::vec![first.clone()];
    for _ in 1..12 {
        players.push(Address::generate(&env));
    }
    for (index, player) in players.iter().enumerate() {
        play_until_summit(&client, player, if index < 6 { 2 } else { 0 });
    }
    let rows = client.leaderboard();
    assert_eq!(rows.len(), 10);
    let mut expected: std::vec::Vec<_> = players
        .iter()
        .map(|p| {
            let stats = client.player(p);
            (
                stats.best,
                core::cmp::Reverse(stats.flags),
                core::cmp::Reverse(stats.quetzals),
            )
        })
        .collect();
    expected.sort();
    let actual: std::vec::Vec<_> = rows
        .iter()
        .map(|row| {
            let stats = client.player(&row.player);
            assert_eq!(
                (row.best, row.flags, row.quetzals, row.flag_style),
                (stats.best, stats.flags, stats.quetzals, stats.flag_style)
            );
            (
                row.best,
                core::cmp::Reverse(row.flags),
                core::cmp::Reverse(row.quetzals),
            )
        })
        .collect();
    assert_eq!(actual, expected[..10]);
    for row in rows.iter() {
        assert_eq!(
            rows.iter()
                .filter(|other| other.player == row.player)
                .count(),
            1
        );
    }
}

#[test]
fn set_flag_requires_auth_and_updates_stats_and_leaderboard() {
    let (env, client, player) = setup();
    client.set_flag(&player, &3);
    assert_eq!(client.player(&player).flag_style, 3);
    assert!(client.leaderboard().is_empty());
    play_until_summit(&client, &player, 2);
    assert_eq!(client.leaderboard().get(0).unwrap().flag_style, 3);
    client.set_flag(&player, &5);
    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    symbol_short!("set_flag"),
                    (player.clone(), 5u32).into_val(&env)
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    let stats = client.player(&player);
    let rows = client.leaderboard();
    assert_eq!(stats.flag_style, 5);
    assert_eq!(rows.get(0).unwrap().flag_style, 5);
    assert_eq!(
        client.try_set_flag(&player, &6),
        Err(Ok(Error::InvalidFlag))
    );
    assert_eq!(client.player(&player), stats);
    assert_eq!(client.leaderboard(), rows);
}

#[test]
fn ranked_row_tracks_quetzals_between_summits() {
    let (_env, client, player) = setup();
    play_until_summit(&client, &player, 1);

    let mut found = false;
    for _ in 0..MAX_PLAYS {
        let turn = play_preferred(&client, &player, 0);
        let row_quetzals = client
            .leaderboard()
            .iter()
            .find(|row| row.player == player)
            .map(|row| row.quetzals)
            .unwrap();
        assert_eq!(row_quetzals, client.player(&player).quetzals);
        if turn.quetzal && !turn.summit {
            found = true;
            break;
        }
    }
    assert!(found, "no quetzal between summits in {MAX_PLAYS} plays");
}

#[test]
fn v5_route_and_opening() {
    let (_env, client, player) = setup();
    assert_eq!(SUMMIT_CAMP, 12);
    let [a, b, c] = cards(client.climb(&player).hand);
    assert!(a != b && a != c && b != c);
    assert!([a, b, c].into_iter().all(|card| card <= CAMP_CARD));
    assert_eq!(client.try_play(&player, &5, &client.climb(&player).rev), Err(Ok(Error::CardNotInHand)));
}

#[test]
fn summit_can_change_the_opening_without_allowing_rerolls() {
    let (env, client, player) = setup();
    let opening = client.climb(&player).hand;
    let mut climb = client.climb(&player);
    climb.camp = SUMMIT_CAMP - 1;
    climb.hand = (0, 1, CAMP_CARD);
    climb.guide = true;
    env.as_contract(&client.address, || {
        crate::storage::save_climb(&env, &player, &mut climb);
    });
    let summit = client.play(&player, &0, &client.climb(&player).rev);
    assert!(summit.summit);
    assert_eq!(summit.flags, 1);
    assert_ne!(summit.hand, opening);
    assert!(cards(summit.hand).into_iter().all(|card| card <= CAMP_CARD));
    assert_eq!(client.climb(&player).hand, summit.hand);
    assert_eq!(client.climb(&player).hand, summit.hand);

    let next = client.play(&player, &summit.hand.0, &client.climb(&player).rev);
    assert!(!next.summit);
    env.ledger().set_sequence_number(next.expires_ledger + 1);
    assert_eq!(client.climb(&player).hand, summit.hand);
}

#[test]
fn abandon_requires_auth_and_preserves_opening_but_not_later_deals() {
    let (env, client, player) = setup();
    let opening = client.climb(&player);
    let card = cards(opening.hand).into_iter().find(|&card| card < CAMP_CARD).unwrap();
    // Successful authorization may create a host nonce even for a game-state no-op.
    let game_state = || {
        let mut entries = env.to_ledger_snapshot().ledger_entries;
        entries.retain(|(key, _)| {
            !matches!(key.as_ref(), LedgerKey::ContractData(data) if matches!(data.key, ScVal::LedgerKeyNonce(_)))
        });
        entries
    };
    let mut later_hands = std::collections::BTreeSet::new();
    let mut advanced = false;
    for _ in 0..8 {
        let turn = client.play(&player, &card, &client.climb(&player).rev);
        advanced |= turn.camp > 0;
        later_hands.insert(turn.hand);
        let climb = client.climb(&player);
        let mut expected_stats = client.player(&player);
        let totals = client.totals();
        let rows = client.leaderboard();

        assert!(client.mock_auths(&[]).try_abandon(&player).is_err());
        assert_eq!(client.climb(&player), climb);
        assert_eq!(client.player(&player), expected_stats);

        client.mock_all_auths().abandon(&player);
        expected_stats.falls += 1;
        expected_stats.rev += 1;
        let mut reset = opening.clone();
        reset.rev = expected_stats.rev;
        assert_eq!(client.climb(&player), reset);
        assert_eq!(client.player(&player), expected_stats);
        assert_eq!(client.totals(), totals);
        assert_eq!(client.leaderboard(), rows);

        let before = game_state();
        client.abandon(&player);
        assert_eq!(game_state(), before);
    }
    assert!(advanced && later_hands.len() > 1);

    let turn = client.play(&player, &card, &client.climb(&player).rev);
    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    let expired = game_state();
    client.abandon(&player);
    assert_eq!(game_state(), expired);
}

#[test]
fn active_boots_are_excluded_even_when_absent_from_the_previous_hand() {
    let (env, client, player) = setup();
    let mut climb = client.climb(&player);
    climb.hand = (0, 1, CAMP_CARD);
    env.as_contract(&client.address, || {
        // Find a deterministic seed whose control draw includes Botas.
        for byte in 0..=u8::MAX {
            let seed = soroban_sdk::Bytes::from_array(&env, &[byte; 32]);
            env.prng().seed(seed.clone());
            if crate::contains(crate::deal_hand(&env, &climb), crate::BOOTS) {
                climb.boots = 2;
                env.prng().seed(seed);
                assert!(!crate::contains(crate::deal_hand(&env, &climb), crate::BOOTS));
                return;
            }
        }
        panic!("no control draw included Botas");
    });
}

fn play_forced(env: &Env, client: &SubeElChirripoClient, player: &Address, card: u32) -> Turn {
    force_card(env, client, player, card);
    client.play(player, &card, &client.climb(player).rev)
}

fn play_rolled(env: &Env, client: &SubeElChirripoClient, player: &Address, card: u32, roll: u64) -> Turn {
    force_card(env, client, player, card);
    let expected = client.climb(player).rev;
    env.as_contract(&client.address, || {
        for byte in 0..=u8::MAX {
            let seed = soroban_sdk::Bytes::from_array(env, &[byte; 32]);
            env.prng().seed(seed.clone());
            if env.prng().gen_range::<u64>(1..=6) == roll {
                env.prng().seed(seed);
                return SubeElChirripo::play(env.clone(), player.clone(), card, expected).unwrap();
            }
        }
        panic!("no deterministic die roll {roll}");
    })
}

#[test]
fn guia_protects_exactly_one_trail_and_survives_acampar_and_borrar() {
    let (env, client, player) = setup();
    play_forced(&env, &client, &player, CAMP_CARD);
    let before = client.climb(&player);
    let guide = play_forced(&env, &client, &player, 4);
    assert_eq!((guide.camp, guide.turns), (before.camp, before.turns));
    assert_eq!(client.climb(&player).rev, before.rev + 1);
    for support in [CAMP_CARD, 5] {
        play_forced(&env, &client, &player, support);
        assert!(client.climb(&player).guide);
    }
    let protected = play_rolled(&env, &client, &player, 2, 1);
    assert_eq!((protected.roll, protected.landslide, protected.camp), (1, false, 3));
    assert!(!client.climb(&player).guide);
    let unprotected = play_rolled(&env, &client, &player, 2, 1);
    assert_eq!((unprotected.roll, unprotected.landslide, unprotected.camp), (1, true, 2));
}

#[test]
fn borrar_floors_at_zero_and_cannot_be_dealt_again_that_climb() {
    let (env, client, player) = setup();
    let erased = play_forced(&env, &client, &player, 5);
    assert_eq!((erased.turns, erased.camp), (0, 0));
    assert!(client.climb(&player).erased);
    let rest = play_forced(&env, &client, &player, CAMP_CARD);
    assert!(!cards(rest.hand).contains(&5));
    assert_eq!(client.try_play(&player, &5, &client.climb(&player).rev), Err(Ok(Error::CardNotInHand)));

    let mut climb = client.climb(&player);
    climb.hand = (0, 1, CAMP_CARD); // Not excluded merely because it was in the previous hand.
    env.as_contract(&client.address, || {
        for byte in 0..=u8::MAX {
            let seed = soroban_sdk::Bytes::from_array(&env, &[byte; 32]);
            let mut control = climb.clone();
            control.erased = false;
            env.prng().seed(seed.clone());
            if cards(crate::deal_hand(&env, &control)).contains(&5) {
                env.prng().seed(seed);
                assert!(!cards(crate::deal_hand(&env, &climb)).contains(&5));
                return;
            }
        }
        panic!("no control draw included Borrar");
    });
}

#[test]
fn botas_boosts_only_successful_trails_for_three_paid_plays() {
    let (env, client, player) = setup();
    let boots = play_forced(&env, &client, &player, 6);
    assert_eq!((boots.turns, boots.camp, client.climb(&player).boots), (1, 0, 3));
    for support in [4, 5] {
        play_forced(&env, &client, &player, support);
        assert_eq!(client.climb(&player).boots, 3);
    }
    for (card, gain, remaining) in [(0, 2, 2), (1, 3, 1), (2, 4, 0), (0, 1, 0)] {
        let trail = play_rolled(&env, &client, &player, card, 6);
        assert!(!trail.landslide);
        assert_eq!(trail.camp - trail.camp_before, gain);
        assert_eq!(client.climb(&player).boots, remaining);
    }

    client.abandon(&player);
    play_rolled(&env, &client, &player, 1, 6);
    play_forced(&env, &client, &player, 6);
    let slide = play_rolled(&env, &client, &player, 2, 1);
    assert!(slide.landslide);
    assert_eq!(slide.camp, slide.camp_before - 1);
    assert_eq!(client.climb(&player).boots, 2);
    let rest = play_forced(&env, &client, &player, CAMP_CARD);
    assert_eq!(rest.camp, slide.camp);
    assert_eq!(client.climb(&player).boots, 1);
    let last = play_rolled(&env, &client, &player, 0, 6);
    assert_eq!(last.camp - last.camp_before, 2);
    assert_eq!(client.climb(&player).boots, 0);
}

#[test]
fn borrar_reduces_summit_record_but_not_paid_turns() {
    let (env, client, player) = setup();
    let mut climb = client.climb(&player);
    climb.camp = 11;
    climb.turns = 4;
    climb.hand = (5, 0, 1);
    climb.guide = true;
    env.as_contract(&client.address, || {
        crate::storage::save_climb(&env, &player, &mut climb);
    });
    assert_eq!(client.play(&player, &5, &client.climb(&player).rev).turns, 3);
    assert_eq!(client.try_play(&player, &5, &client.climb(&player).rev), Err(Ok(Error::CardNotInHand)));
    force_card(&env, &client, &player, 2);
    let summit = client.play(&player, &2, &client.climb(&player).rev);
    assert!(summit.summit);
    assert_eq!((summit.camp, summit.turns, summit.best), (12, 4, 4));
    assert_eq!(client.player(&player).turns_total, 1);
    assert_eq!(client.totals().turns, 1);
    let reset = client.climb(&player);
    assert_eq!((reset.guide, reset.boots, reset.erased), (false, 0, false));
}

#[test]
fn v5_nick_validates_and_updates_leaderboard() {
    let (env, client, player) = setup();
    let nick = |s| soroban_sdk::String::from_str(&env, s);
    assert_eq!(client.get_nick(&player), nick(""));
    client.set_nick(&player, &nick("  A_9- b  "));
    assert_eq!(client.get_nick(&player), nick("A_9- b"));
    play_until_summit(&client, &player, 2);
    assert_eq!(client.leaderboard().get(0).unwrap().nick, nick("A_9- b"));
    client.set_nick(&player, &nick("abcdefghijklmnop"));
    let snapshot = env.to_ledger_snapshot();
    for bad in [" a ", "abcdefghijklmnopq", "abc!", "abc\t", "Ñandú"] {
        assert_eq!(client.try_set_nick(&player, &nick(bad)), Err(Ok(Error::InvalidNick)));
        assert_eq!(env.to_ledger_snapshot().ledger_entries, snapshot.ledger_entries);
    }
    assert!(client.mock_auths(&[]).try_set_nick(&player, &nick("other")).is_err());
    assert_eq!(client.get_nick(&player), nick("abcdefghijklmnop"));
    assert_eq!(client.leaderboard().get(0).unwrap().nick, nick("abcdefghijklmnop"));
}

fn assert_clear_nick_auth(env: &Env, client: &SubeElChirripoClient, player: &Address) {
    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    soroban_sdk::Symbol::new(env, "clear_nick"),
                    (player.clone(),).into_val(env),
                )),
                sub_invocations: std::vec![],
            },
        )],
    );
}

#[test]
fn clear_nick_requires_auth_and_updates_ranked_player() {
    let (env, client, player) = setup();
    let nick = |s| soroban_sdk::String::from_str(&env, s);
    client.set_nick(&player, &nick("Senderista"));
    play_until_summit(&client, &player, 2);
    let mut expected_stats = client.player(&player);
    let mut expected_rows = client.leaderboard();
    let mut row = expected_rows.get(0).unwrap();
    assert_eq!(row.player, player);
    assert_eq!(row.nick, nick("Senderista"));

    assert!(client.mock_auths(&[]).try_clear_nick(&player).is_err());
    assert_eq!(client.player(&player), expected_stats);
    assert_eq!(client.leaderboard(), expected_rows);

    client.mock_all_auths().clear_nick(&player);
    assert_clear_nick_auth(&env, &client, &player);
    expected_stats.nick = None;
    row.nick = nick("");
    expected_rows.set(0, row);
    assert_eq!(client.get_nick(&player), nick(""));
    assert_eq!(client.player(&player), expected_stats);
    assert_eq!(client.leaderboard(), expected_rows);

    client.set_nick(&player, &nick("Nueva"));
    assert_eq!(client.get_nick(&player), nick("Nueva"));
    assert_eq!(client.leaderboard().get(0).unwrap().nick, nick("Nueva"));
}

#[test]
fn clear_nick_without_nick_requires_auth_without_creating_storage() {
    let (env, client, player) = setup();
    let state = || {
        let mut snapshot = env.to_ledger_snapshot();
        snapshot.ledger_entries.retain(|(key, _)| {
            !matches!(key.as_ref(), LedgerKey::ContractData(data) if matches!(data.key, ScVal::LedgerKeyNonce(_)))
        });
        snapshot.ledger_entries
    };
    let before = state();
    assert!(client.mock_auths(&[]).try_clear_nick(&player).is_err());
    client.mock_all_auths().clear_nick(&player);
    assert_clear_nick_auth(&env, &client, &player);
    assert_eq!(state(), before);
    assert!(client.leaderboard().is_empty());
}

#[test]
fn clear_nick_renews_ttls_only_when_removing_a_nick() {
    let (env, client, player) = setup();
    let key = DataKey::Player(player.clone());
    let ttls = || {
        env.as_contract(&client.address, || {
            (
                env.storage().persistent().get_ttl(&key),
                env.storage().instance().get_ttl(),
            )
        })
    };
    let age = || {
        let elapsed = LONG_TTL_EXTEND_TO - LONG_TTL_THRESHOLD + 1;
        env.ledger().with_mut(|li| li.sequence_number += elapsed);
        assert_eq!(ttls(), (LONG_TTL_THRESHOLD - 1, LONG_TTL_THRESHOLD - 1));
    };
    client.set_nick(&player, &soroban_sdk::String::from_str(&env, "Senderista"));
    let renewed = (LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO);
    assert_eq!(ttls(), renewed);
    age();
    client.clear_nick(&player);
    assert_eq!(ttls(), renewed);
    assert!(client.leaderboard().is_empty());

    age();
    let before = ttls();
    client.clear_nick(&player);
    assert_eq!(ttls(), before);
}

#[test]
fn clear_nick_only_changes_the_matching_leaderboard_row() {
    let (env, client, alice) = setup();
    let bob = Address::generate(&env);
    let nick = |s| soroban_sdk::String::from_str(&env, s);
    client.set_nick(&alice, &nick("Primera"));
    client.set_nick(&bob, &nick("Segunda"));
    play_until_summit(&client, &alice, 1);
    play_until_summit(&client, &bob, 0);

    let before = client.leaderboard();
    assert_eq!(before.len(), 2);
    let bob_index = before.iter().position(|row| row.player == bob).unwrap() as u32;
    let mut expected = before.clone();
    let mut row = expected.get(bob_index).unwrap();
    row.nick = nick("");
    expected.set(bob_index, row);

    client.clear_nick(&bob);
    assert_eq!(client.leaderboard(), expected);
    assert_eq!(client.get_nick(&alice), nick("Primera"));
}
