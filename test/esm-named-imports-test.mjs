import {
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
} from "node:timers";
import {
    setTimeout as setTimeoutPromise,
    setImmediate as setImmediatePromise,
} from "node:timers/promises";
import helpers from "./helpers/setup-tests.js";

const { FakeTimers, assert, refute, sinon } = helpers;

describe("ES module named imports of Node timers", function () {
    let clock;

    afterEach(function () {
        if (clock) {
            clock.uninstall();
            clock = undefined;
        }
    });

    it("fakes named imports from node:timers", function () {
        const originalSetTimeout = setTimeout;
        clock = FakeTimers.install();
        const stub = sinon.stub();

        refute.same(setTimeout, originalSetTimeout);

        setTimeout(stub, 100);
        clock.tick(99);
        assert.isFalse(stub.called);
        clock.tick(1);
        assert.isTrue(stub.calledOnce);
    });

    it("fakes clearTimeout and setInterval named imports", function () {
        clock = FakeTimers.install();
        const timeoutStub = sinon.stub();
        const intervalStub = sinon.stub();

        const timeoutId = setTimeout(timeoutStub, 10);
        clearTimeout(timeoutId);
        const intervalId = setInterval(intervalStub, 10);
        clock.tick(30);
        clearInterval(intervalId);

        assert.isFalse(timeoutStub.called);
        assert.equals(intervalStub.callCount, 3);
    });

    it("fakes named imports from node:timers/promises", async function () {
        clock = FakeTimers.install();
        const stub = sinon.stub();

        setTimeoutPromise(100, "value").then(stub);
        await clock.tickAsync(99);
        assert.isFalse(stub.called);
        await clock.tickAsync(1);
        assert.isTrue(stub.calledOnceWith("value"));

        const immediate = sinon.stub();
        setImmediatePromise("next").then(immediate);
        await clock.runAllAsync();
        assert.isTrue(immediate.calledOnceWith("next"));
    });

    it("restores named imports on uninstall", function () {
        const originalSetTimeout = setTimeout;
        const originalSetTimeoutPromise = setTimeoutPromise;

        clock = FakeTimers.install();
        clock.uninstall();
        clock = undefined;

        assert.same(setTimeout, originalSetTimeout);
        assert.same(setTimeoutPromise, originalSetTimeoutPromise);
    });

    it("leaves named imports alone when faking another global", function () {
        const originalSetTimeout = setTimeout;
        const fakeGlobal = {
            Date,
            setTimeout: globalThis.setTimeout,
            clearTimeout: globalThis.clearTimeout,
        };

        clock = FakeTimers.withGlobal(fakeGlobal).install({
            toFake: ["setTimeout", "clearTimeout"],
        });

        assert.same(setTimeout, originalSetTimeout);
    });
});
