"use strict";

const { FakeTimers, assert, sinon } = require("./helpers/setup-tests");

// tick() stops looking for due timers when the earliest one in the heap is
// after the tick range. These tests change callAt in every way the clock
// can and check that a timer that became the earliest still fires.
describe("timer order after callAt changes", function () {
    let clock;

    beforeEach(function () {
        clock = FakeTimers.createClock();
    });

    it("refresh() moves the refreshed timer behind an earlier one", function () {
        const first = sinon.spy();
        const refreshed = sinon.spy();
        clock.setTimeout(first, 100);
        const timer = clock.setTimeout(refreshed, 60);

        clock.tick(50);
        if (typeof timer === "object") {
            timer.refresh(); // now due at 110
        } else {
            this.skip();
        }
        clock.tick(55);

        assert.isTrue(first.calledOnce);
        assert.isFalse(refreshed.called);
        clock.tick(5);
        assert.isTrue(refreshed.calledOnce);
    });

    it("an interval moves behind a timeout after it fires", function () {
        const interval = sinon.spy();
        const timeout = sinon.spy();
        clock.setInterval(interval, 100);
        clock.setTimeout(timeout, 150);

        clock.tick(100);
        assert.isTrue(interval.calledOnce);
        clock.tick(60);

        assert.isTrue(timeout.calledOnce);
        assert.isTrue(interval.calledOnce);
    });

    it("jump() fires overdue timers and keeps later ones in order", function () {
        const calls = [];
        clock.setTimeout(() => calls.push("a"), 30);
        clock.setTimeout(() => calls.push("b"), 10);
        clock.setTimeout(() => calls.push("c"), 200);

        // jump() moves both overdue timers to 50, so creation order decides
        clock.jump(50);
        assert.equals(calls, ["a", "b"]);
        clock.tick(149);
        assert.equals(calls, ["a", "b"]);
        clock.tick(1);
        assert.equals(calls, ["a", "b", "c"]);
    });

    it("setSystemTime() keeps timers due at the same relative times", function () {
        const calls = [];
        clock.setTimeout(() => calls.push("a"), 100);
        clock.setTimeout(() => calls.push("b"), 50);

        clock.setSystemTime(1000);
        clock.tick(49);
        assert.equals(calls, []);
        clock.tick(1);
        assert.equals(calls, ["b"]);
        clock.tick(50);
        assert.equals(calls, ["b", "a"]);
    });

    it("reset() drops long-lived timers so new ones still fire", function () {
        const old = sinon.spy();
        const fresh = sinon.spy();
        clock.setTimeout(old, 1000);

        clock.reset();
        clock.setTimeout(fresh, 10);
        clock.tick(10);

        assert.isTrue(fresh.calledOnce);
        clock.tick(1000);
        assert.isFalse(old.called);
    });
});
