// ---- Fitness gifts (SCFitnessGift in the game; Tools/support/fitness_gift.py makes them) -------------------
// A link posted in Discord, https://www.supercricket3.com/fit?g=<id>, opens the game, which calls claimFitnessGift
// with the id. This decides whether the claim stands: the gift is live, this player has not had it, and they are not
// flagged on the Suspect statistic. The refill itself is save data, so the client applies it once this says ok.
//
// The gifts live in Title Internal Data, which clients cannot read:
//   fitness_gifts = {"gifts": [{"id": "fit-1223-a7k", "made": "<ISO>", "until": "<ISO>", "stopped": false}]}
// Each player's claimed ids are kept in their internal data, so a reinstall or a second phone cannot claim again.

var FITNESS_GIFTS_KEY = "fitness_gifts";
var FITNESS_CLAIMED_KEY = "fitness_gifts_claimed";
var FITNESS_GIFT_ID = /^[A-Za-z0-9_-]{1,40}$/;

handlers.claimFitnessGift = function (args) {
    args = args || {};
    var giftId = String(args.giftId || "").trim();
    if (!FITNESS_GIFT_ID.test(giftId)) return { ok: false, reason: "unknown" };

    var gifts = [];
    var titleData = server.GetTitleInternalData({ Keys: [FITNESS_GIFTS_KEY] }).Data || {};
    try { gifts = (JSON.parse(titleData[FITNESS_GIFTS_KEY] || "{}").gifts) || []; } catch (e) { gifts = []; }
    var gift = null;
    for (var i = 0; i < gifts.length; i++) if (gifts[i] && gifts[i].id === giftId) gift = gifts[i];
    if (!gift) return { ok: false, reason: "unknown" };

    var until = Date.parse(gift.until);
    if (gift.stopped || !(until > Date.now())) return { ok: false, reason: "expired", until: gift.until };

    var stats = server.GetPlayerStatistics({ PlayFabId: currentPlayerId, StatisticNames: [SUSPECT_STAT] }).Statistics || [];
    for (var s = 0; s < stats.length; s++) {
        if (stats[s].StatisticName === SUSPECT_STAT && stats[s].Value > 0) return { ok: false, reason: "not_allowed" };
    }

    var claimed = readInternal(FITNESS_CLAIMED_KEY) || [];
    if (claimed.indexOf(giftId) >= 0) return { ok: false, reason: "claimed", until: gift.until };

    claimed.push(giftId);
    writeInternal(FITNESS_CLAIMED_KEY, claimed.slice(-50));
    // fitness and max are what the client reported before the refill: analytics only, never trusted for anything.
    server.WritePlayerEvent({
        PlayFabId: currentPlayerId,
        EventName: "fitness_gift_claimed",
        Body: { giftId: giftId, fitness: Number(args.fitness) || 0, max: Number(args.max) || 0 }
    });
    return { ok: true, giftId: giftId, until: gift.until };
};
