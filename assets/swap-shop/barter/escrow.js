/* Swap Shop Barter escrow adapter.
   Preview/sandbox mode lets every Tier 2 step run before live API keys exist.
   Live mode is adapter-ready for Escrow.com (paired transactions) and PayKeeper. */
(function (root) {
  'use strict';

  function money(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  /* Escrow.com published schedule from the v1 blueprint:
     2.6% of the transaction, $50 minimum, up to $5,000. Card/PayPal adds 3.05%. */
  function escrowComFeePerLeg(agreedValue, payMethod) {
    var v = Number(agreedValue) || 0;
    var fee = Math.max(50, v * 0.026);
    if (v > 5000) fee = v * 0.026;
    if (payMethod === 'card' || payMethod === 'paypal') fee += v * 0.0305;
    return money(fee);
  }

  function quoteFees(agreedValue, payMethod) {
    var perLeg = escrowComFeePerLeg(agreedValue, payMethod || 'ach');
    return {
      provider: 'escrow.com',
      mode: 'sandbox',
      payMethod: payMethod || 'ach',
      agreedValue: money(agreedValue),
      feePerLeg: perLeg,
      feeBothLegs: money(perLeg * 2),
      collateralPerParty: money(agreedValue),
      siteCommission: 0,
      note: 'Paired one-way transactions, one per direction. Preview uses published Escrow.com standard fees.'
    };
  }

  function createSandboxHold(trade) {
    var id = 'sbx-' + Date.now().toString(36);
    return {
      id: id,
      provider: trade.provider || 'escrow.com',
      mode: 'sandbox',
      status: 'awaiting_funding',
      agreedValue: money(trade.agreedValue),
      legs: {
        A: { payer: 'A', receiver: 'B', amount: money(trade.agreedValue), status: 'unfunded' },
        B: { payer: 'B', receiver: 'A', amount: money(trade.agreedValue), status: 'unfunded' }
      }
    };
  }

  function fundLeg(hold, party) {
    if (!hold || !hold.legs || !hold.legs[party]) return hold;
    hold.legs[party].status = 'funded';
    hold.legs[party].fundedAt = new Date().toISOString();
    var both = hold.legs.A.status === 'funded' && hold.legs.B.status === 'funded';
    hold.status = both ? 'funded' : 'partially_funded';
    return hold;
  }

  function releaseOnComplete(hold) {
    if (!hold) return hold;
    hold.status = 'released';
    hold.legs.A.status = 'returned_to_payer';
    hold.legs.B.status = 'returned_to_payer';
    hold.releasedAt = new Date().toISOString();
    return hold;
  }

  var api = {
    escrowComFeePerLeg: escrowComFeePerLeg,
    quoteFees: quoteFees,
    createSandboxHold: createSandboxHold,
    fundLeg: fundLeg,
    releaseOnComplete: releaseOnComplete,
    money: money
  };

  root.TrdSwapEscrow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
