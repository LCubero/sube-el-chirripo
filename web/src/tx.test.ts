import { Account, Keypair, SorobanDataBuilder, Transaction, TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import { Client } from './bindings/src/index.js';
import { contractId, networkPassphrase, rpcUrl } from './config.ts';
import { resourceMargin, submitAction } from './tx.ts';

describe('resourceMargin', () => {
  it('rounds up multipliers and covers a summit write budget', () => {
    expect(resourceMargin({ instructions: 101, diskReadBytes: 1001, writeBytes: 648, fee: 100n })).toEqual({
      instructions: 127, diskReadBytes: 3812, writeBytes: 2508, fee: 150n,
    });
  });

  it('adds byte headroom even if simulation declares none, and rounds the fee up', () => {
    expect(resourceMargin({ instructions: 0, diskReadBytes: 0, writeBytes: 0, fee: 101n })).toEqual({
      instructions: 0, diskReadBytes: 2560, writeBytes: 1536, fee: 152n,
    });
  });
});

describe('submitAction', () => {
  it('preserves the footprint and signs the padded envelope; ignores the simulation return', async () => {
    const keypair = Keypair.random();
    const player = keypair.publicKey();
    const footprintKey = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: keypair.xdrPublicKey() }));
    const data = new SorobanDataBuilder().setResources(101, 1001, 648)
      .setResourceFee('100').setFootprint([footprintKey], []);
    const server = new rpc.Server(rpcUrl);
    vi.spyOn(server, 'getAccount').mockResolvedValue(new Account(player, '9'));
    vi.spyOn(server, 'simulateTransaction').mockResolvedValue({
      _parsed: true, id: 'test', latestLedger: 1, events: [], minResourceFee: '100',
      transactionData: data, result: { auth: [], retval: xdr.ScVal.scvU32(99) },
    });
    const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({
      status: 'PENDING', hash: 'unused', latestLedger: 1, latestLedgerCloseTime: 1,
    });
    // Only status and returnValue are consumed on the success path.
    const confirmed = { status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvVoid() };
    const poll = vi.spyOn(server, 'getTransaction').mockResolvedValue(confirmed as rpc.Api.GetTransactionResponse);
    const onStep = vi.fn();
    const result = await submitAction({ method: 'set_flag', player, style: 3 }, {
      server, client: new Client({ contractId, networkPassphrase, rpcUrl }), onStep,
      sign: async unsigned => {
        const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
        const envelope = tx.toEnvelope();
        if (envelope.type !== 'envelopeTypeTx' || envelope.value.tx.ext.type !== 'sorobanData') throw new Error('Missing data');
        const soroban = envelope.value.tx.ext.value;
        expect(soroban.resources.footprint.toXdr()).toEqual(data.build().resources.footprint.toXdr());
        expect(soroban.resources.writeBytes).toBe(2508);
        expect(soroban.resourceFee).toBe(150n);
        expect(tx.fee).toBe('250');
        expect(tx.sequence).toBe('10');
        tx.sign(keypair);
        return tx.toXDR();
      },
    });
    expect(result.value).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(poll).toHaveBeenCalledWith(result.hash);
    expect(onStep.mock.calls.flat()).toEqual(['preparing', 'signature', 'sending', 'confirming']);
  });

  it('restores an archived record with a signed RestoreFootprint, then re-simulates and plays', async () => {
    const keypair = Keypair.random();
    const player = keypair.publicKey();
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: keypair.xdrPublicKey() }));
    const data = () => new SorobanDataBuilder().setResources(100, 100, 100).setResourceFee('100').setFootprint([key], []);
    const server = new rpc.Server(rpcUrl);
    vi.spyOn(server, 'getAccount').mockImplementation(async () => new Account(player, '9'));
    const base = { _parsed: true, id: 'test', latestLedger: 1, events: [], minResourceFee: '100', transactionData: data(), result: { auth: [], retval: xdr.ScVal.scvVoid() } };
    const simulate = vi.spyOn(server, 'simulateTransaction')
      .mockResolvedValueOnce({ ...base, restorePreamble: { minResourceFee: '200', transactionData: data().setResourceFee('200') } } as rpc.Api.SimulateTransactionResponse)
      .mockResolvedValueOnce(base as rpc.Api.SimulateTransactionResponse);
    const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING', hash: 'unused', latestLedger: 1, latestLedgerCloseTime: 1 });
    const confirmed = { status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvVoid() };
    vi.spyOn(server, 'getTransaction').mockResolvedValue(confirmed as rpc.Api.GetTransactionResponse);
    const signedOps: string[] = [];
    await submitAction({ method: 'set_flag', player, style: 1 }, {
      server, client: new Client({ contractId, networkPassphrase, rpcUrl }),
      sign: async unsigned => {
        const tx = TransactionBuilder.fromXDR(unsigned, networkPassphrase) as Transaction;
        signedOps.push(tx.operations[0].type);
        if (tx.operations[0].type === 'restoreFootprint') expect(tx.fee).toBe('300');
        tx.sign(keypair);
        return tx.toXDR();
      },
    });
    expect(signedOps).toEqual(['restoreFootprint', 'invokeHostFunction']);
    expect(simulate).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
