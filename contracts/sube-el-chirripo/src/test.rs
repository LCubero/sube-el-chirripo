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
    Error, SubeElChirripo, SubeElChirripoClient, Turn, CAMP_CARD, STARTING_HAND, SUMMIT_CAMP,
};

const MAX_PLAYS: u32 = 300;

fn setup<'a>() -> (Env, SubeElChirripoClient<'a>, Address) {
    let env = Env::default();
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

fn play_preferred(client: &SubeElChirripoClient, player: &Address, trail: u32) -> Turn {
    let hand = client.climb(player).hand;
    let card = if trail == hand.0 || trail == hand.1 {
        trail
    } else {
        CAMP_CARD
    };
    client.play(player, &card)
}

fn play_until_summit(client: &SubeElChirripoClient, player: &Address, trail: u32) -> Turn {
    let initial_turns = client.climb(player).turns;
    for turns in 1..=MAX_PLAYS {
        let turn = play_preferred(client, player, trail);
        assert_eq!(turn.turns, initial_turns + turns);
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
            if turn.rested {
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
    let (_env, client, player) = setup();
    for _ in 0..MAX_PLAYS {
        let turn = play_preferred(&client, &player, 2);
        if turn.rested {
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
fn invalid_trail_is_rejected_and_changes_nothing() {
    let (_env, client, player) = setup();
    client.play(&player, &0);
    let climb_before = client.climb(&player);

    assert_eq!(client.try_play(&player, &4), Err(Ok(Error::InvalidTrail)));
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
            client.try_play(&player, &card),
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
    assert_rejected(2);
    let turn = client.play(&player, &CAMP_CARD);
    assert_rejected(3 - turn.hand.0 - turn.hand.1);
}

#[test]
fn acampar_renews_the_window_and_deals_without_rolling() {
    let (env, client, player) = setup();
    let advanced = (0..MAX_PLAYS)
        .map(|_| client.play(&player, &client.climb(&player).hand.0))
        .find(|turn| turn.camp > 0)
        .expect("trail cards never advanced the climb");
    assert!(!advanced.summit);
    let mut before = client.climb(&player);
    assert_eq!(before.camp, advanced.camp);
    let mut changed = false;
    for _ in 0..12 {
        let stats = client.player(&player);
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + 1);
        let turn = client.play(&player, &CAMP_CARD);
        let after = client.climb(&player);
        assert_eq!(turn.card, CAMP_CARD);
        assert!(turn.rested);
        assert_eq!(turn.roll, 0);
        assert!(!turn.landslide && !turn.quetzal && !turn.summit);
        assert_eq!((turn.camp, turn.turns), (before.camp, before.turns + 1));
        assert_eq!((after.camp, after.turns), (before.camp, before.turns + 1));
        assert_eq!(after.expires_ledger, env.ledger().sequence() + CLIMB_WINDOW);
        assert!(after.expires_ledger > before.expires_ledger);
        assert_eq!(after.hand, turn.hand);
        let after_stats = client.player(&player);
        assert_eq!(after_stats.rests, stats.rests + 1);
        assert_eq!(after_stats.turns_total, stats.turns_total + 1);
        changed |= after.hand != before.hand;
        before = after;
    }
    assert!(changed, "Acampar never changed the hand");
}

#[test]
fn dealt_hands_cover_each_distinct_sorted_pair() {
    let (_env, client, player) = setup();
    let mut seen = [false; 3];
    for _ in 0..60 {
        let turn = client.play(&player, &CAMP_CARD);
        let (a, b) = turn.hand;
        assert!(a < b && b <= 2, "invalid hand {:?}", turn.hand);
        assert_eq!(client.climb(&player).hand, turn.hand);
        seen[(3 - a - b) as usize] = true;
    }
    assert_eq!(seen, [true; 3]);
}

#[test]
fn cumulative_stats_count_turns_landslides_and_rests() {
    let (_env, client, player) = setup();
    let (mut landslides, mut rests) = (0, 0);
    for turns in 1..=60 {
        let hand = client.climb(&player).hand;
        let card = if turns % 3 == 0 { CAMP_CARD } else { hand.1 };
        let turn = client.play(&player, &card);
        landslides += u64::from(card != CAMP_CARD && turn.roll <= card + 1);
        rests += u64::from(card == CAMP_CARD);
        let stats = client.player(&player);
        assert_eq!(
            (
                stats.turns_total,
                stats.landslides,
                stats.rests,
                stats.falls
            ),
            (turns, landslides, rests, 0)
        );
        assert_eq!(client.totals().turns, turns);
    }
    assert!(landslides > 0 && landslides < 40);
    assert_eq!(rests, 20);
}

#[test]
fn play_requires_player_auth() {
    let (env, client, player) = setup();
    client.play(&player, &1);

    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    symbol_short!("play"),
                    (player.clone(), 1u32).into_val(&env),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

#[test]
fn expiry_resets_hand_and_counts_one_fall() {
    let (env, client, player) = setup();
    assert_eq!(client.climb(&player).hand, STARTING_HAND);
    let turn = (0..MAX_PLAYS)
        .map(|_| play_preferred(&client, &player, 0))
        .find(|turn| turn.camp > 0)
        .expect("Seguro never advanced");
    assert_eq!(turn.expires_ledger, env.ledger().sequence() + CLIMB_WINDOW);

    // Last valid ledger: the climb is still there.
    env.ledger().set_sequence_number(turn.expires_ledger);
    let live = client.climb(&player);
    assert_eq!((live.camp, live.turns), (turn.camp, turn.turns));

    // One ledger later the entry is still stored, but the game rule says
    // you came down the mountain.
    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    let expired = client.climb(&player);
    assert_eq!(
        (expired.camp, expired.expires_ledger, expired.turns),
        (0, 0, 0)
    );
    assert_eq!(expired.hand, STARTING_HAND);
    assert_eq!(client.player(&player).falls, 0);
    assert_eq!(client.try_play(&player, &2), Err(Ok(Error::CardNotInHand)));
    assert_eq!(client.player(&player).falls, 0);
    let next = client.play(&player, &0);
    assert_eq!(next.camp_before, 0);
    assert_eq!(next.camp, u32::from(!next.landslide));
    assert_eq!(next.turns, 1);
    assert_eq!(client.player(&player).falls, 1);
    client.play(&player, &CAMP_CARD);
    assert_eq!(client.player(&player).falls, 1);
}

#[test]
fn temporary_climb_is_deleted_after_its_ttl() {
    let (env, client, player) = setup();
    let turn = client.play(&player, &0);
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
    client.play(&player, &CAMP_CARD);
    assert_eq!(client.player(&player).falls, 0);
}

#[test]
fn summit_updates_counters_and_keeps_the_fastest_climb() {
    let (env, client, player) = setup();
    assert_eq!(client.player(&player).best, 0);
    // Start with a deliberately slow climb so the record can improve.
    for _ in 0..12 {
        client.play(&player, &CAMP_CARD);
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

    assert_eq!(first.hand, STARTING_HAND);
    assert_eq!(climb.hand, STARTING_HAND);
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
        let turn = client.play(&player, &card);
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
    client.play(&player, &CAMP_CARD);
    let player_key = DataKey::Player(player.clone());
    let ttls = || {
        env.as_contract(&client.address, || {
            (
                env.storage().persistent().get_ttl(&player_key),
                env.storage().instance().get_ttl(),
            )
        })
    };
    for card in [CAMP_CARD, STARTING_HAND.0] {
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
        let turn = client.play(&player, &card);
        assert_eq!(turn.rested, card == CAMP_CARD);
        assert_eq!(
            ttls(),
            (LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO),
            "Player and instance TTL must renew on card {card}"
        );
    }

    // Compare footprints without contract-code TTL renewal in the snapshot diffs.
    let (rest, keys) = play_and_changed_keys(CAMP_CARD);
    assert!(rest.rested);
    assert_eq!(keys.len(), 3, "changed keys: {keys:#?}");
    let mut saw_trail = false;
    for _ in 0..MAX_PLAYS {
        let (turn, changed) = play_and_changed_keys(client.climb(&player).hand.1);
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
        assert!(!(turn.quetzal && turn.landslide));
        count += u32::from(turn.quetzal);
        assert_eq!(turn.quetzals, count);
        assert_eq!(client.player(&player).quetzals, count);
    }
    assert!(saw_landslide && count > 0);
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
    // Force a best-turns tie with different flag counts.
    for player in [&first, &players[1]] {
        for _ in 0..40 {
            if client.player(player).best == 3 {
                break;
            }
            play_until_summit(&client, player, 2);
        }
        assert_eq!(client.player(player).best, 3);
    }
    let other_flags = client.player(&players[1]).flags;
    for _ in 0..other_flags {
        if client.player(&first).flags > other_flags {
            break;
        }
        play_until_summit(&client, &first, 2);
    }
    assert!(client.player(&first).flags > other_flags);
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
    assert_eq!(rows.iter().filter(|row| row.player == first).count(), 1);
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
