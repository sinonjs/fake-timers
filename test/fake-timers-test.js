"use strict";

/* global Temporal */

const {
    addTimerReturnsObject,
    assert,
    FakeTimers,
    GlobalDate,
    hrtimeBigintPresent,
    hrtimePresent,
    nextTickPresent,
    NOOP,
    performanceMarkPresent,
    performanceNowPresent,
    temporalPresent,
    promisePresent,
    queueMicrotaskPresent,
    refute,
    setImmediatePresent,
    sinon,
    utilPromisify,
    utilPromisifyAvailable,
    hasV8StyleStackFormat,
} = require("./helpers/setup-tests");

let timersModule, timersPromisesModule, perfHooksModule;

/* eslint-disable no-underscore-dangle */
globalThis.__runs ||= 0;

let environmentSupportsCallingBuiltInsOnAlternativeThis = true;
try {
    setTimeout.call({}, NOOP, 0);
} catch {
    // Google Puppeteer will throw "Illegal invocation"
    environmentSupportsCallingBuiltInsOnAlternativeThis = false;
}

const isRunningInWatchMode = ++globalThis.__runs > 1;
/* eslint-enable no-underscore-dangle */

if (typeof require === "function" && typeof module === "object") {
    try {
        timersModule = require("timers");
    } catch {
        // ignored
    }
    try {
        timersPromisesModule = require("timers/promises");
    } catch {
        // ignored
    }
    try {
        perfHooksModule = require("perf_hooks");
    } catch {
        // ignored
    }
}

describe("FakeTimers", function () {
    describe("setTimeout", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
            FakeTimers.callbackCalled = false;
        });

        afterEach(function () {
            delete FakeTimers.callbackCalled;
        });

        it("throws if no arguments", function () {
            const clock = this.clock;

            assert.exception(() => {
                clock.setTimeout();
            });
        });

        it("returns numeric id or object with numeric id", function () {
            const result = this.clock.setTimeout(() => {}, 10);

            if (typeof result === "object") {
                assert.isNumber(Number(result));
            } else {
                assert.isNumber(result);
            }
        });

        it("returns unique id", function () {
            const id1 = this.clock.setTimeout(() => {}, 10);
            const id2 = this.clock.setTimeout(() => {}, 10);

            refute.equals(id2, id1);
        });

        it("starts id from a large number", function () {
            const timer = this.clock.setTimeout(() => {}, 10);

            assert.isTrue(Number(timer) >= 1e12);
        });

        it("sets timers on instance", function () {
            const clock1 = FakeTimers.createClock();
            const clock2 = FakeTimers.createClock();
            const stubs = [sinon.stub(), sinon.stub()];

            clock1.setTimeout(stubs[0], 100);
            clock2.setTimeout(stubs[1], 100);
            clock2.tick(200);

            assert.isFalse(stubs[0].called);
            assert(stubs[1].called);
        });

        it("parses numeric string times", function () {
            this.clock.setTimeout(() => {
                FakeTimers.callbackCalled = true;
            }, "10");
            this.clock.tick(10);

            assert(FakeTimers.callbackCalled);
        });

        it("parses no-numeric string times", function () {
            this.clock.setTimeout(() => {
                FakeTimers.callbackCalled = true;
            }, "string");
            this.clock.tick(10);

            assert(FakeTimers.callbackCalled);
        });

        it("passes setTimeout parameters", function () {
            const clock = FakeTimers.createClock();
            const stub = sinon.stub();

            clock.setTimeout(stub, 2, "the first", "the second");

            clock.tick(3);

            assert.isTrue(stub.calledWithExactly("the first", "the second"));
        });

        it("calls correct timeout on recursive tick", function () {
            const clock = FakeTimers.createClock();
            const stub = sinon.stub();
            const recurseCallback = function () {
                clock.tick(100);
            };

            clock.setTimeout(recurseCallback, 50);
            clock.setTimeout(stub, 100);

            clock.tick(50);
            assert(stub.called);
        });

        it("does not depend on this", function () {
            const clock = FakeTimers.createClock();
            const stub = sinon.stub();
            const setTimeout = clock.setTimeout;

            setTimeout(stub, 100);

            clock.tick(100);
            assert(stub.called);
        });

        it("is not influenced by forward system clock changes", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 5000);
            this.clock.tick(1000);
            this.clock.setSystemTime(new this.clock.Date().getTime() + 1000);
            this.clock.tick(3990);
            assert.equals(stub.callCount, 0);
            this.clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("is not influenced by forward system clock changes during process.nextTick()", function () {
            const me = this;
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 5000);
            this.clock.tick(1000);
            this.clock.nextTick(() => {
                me.clock.setSystemTime(me.clock.now + 1000);
            });
            this.clock.tick(3990);
            assert.equals(stub.callCount, 0);
            this.clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("is not influenced by backward system clock changes", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 5000);
            this.clock.tick(1000);
            this.clock.setSystemTime(new this.clock.Date().getTime() - 1000);
            this.clock.tick(3990);
            assert.equals(stub.callCount, 0);
            this.clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("should work when called from a process.nextTick()", function () {
            const me = this;
            let callbackCalled = false;
            this.clock.nextTick(() => {
                me.clock.setTimeout(() => {
                    callbackCalled = true;
                }, 50);
            });
            this.clock.tick(60);
            assert.equals(callbackCalled, true);
        });

        it("should work when called from a process.nextTick() (across the tick())", function () {
            const me = this;
            let callbackCalled = false;
            this.clock.nextTick(() => {
                me.clock.setTimeout(() => {
                    callbackCalled = true;
                }, 100);
            });
            this.clock.tick(60);
            assert.equals(callbackCalled, false);
            this.clock.tick(41);
            assert.equals(callbackCalled, true);
        });

        it("should work when called from setTimeout(() => process.nextTick())", function () {
            const me = this;
            let callbackCalled = false;
            this.clock.setTimeout(() => {
                me.clock.nextTick(() => {
                    me.clock.setTimeout(() => {
                        callbackCalled = true;
                    }, 50);
                });
            }, 10);
            this.clock.tick(61);
            assert.equals(callbackCalled, true);
        });

        it("handles Infinity and negative Infinity correctly", function () {
            const calls = [];
            this.clock.setTimeout(() => {
                calls.push("NaN");
            }, NaN);
            this.clock.setTimeout(() => {
                calls.push("Infinity");
            }, Number.POSITIVE_INFINITY);
            this.clock.setTimeout(() => {
                calls.push("-Infinity");
            }, Number.NEGATIVE_INFINITY);
            this.clock.runAll();
            assert.equals(calls, ["NaN", "Infinity", "-Infinity"]);
        });

        describe("string callbacks", function () {
            beforeEach(function () {
                this.clock = FakeTimers.createClock();
            });

            it("rejects non-function callbacks", function () {
                const invalidCallback = "FakeTimers.callbackCalled = true";

                assert.exception(
                    () => {
                        this.clock.setTimeout(invalidCallback, 10);
                    },
                    {
                        message: `[ERR_INVALID_CALLBACK]: Callback must be a function. Received ${invalidCallback} of type ${typeof invalidCallback}`,
                    },
                );
            });
        });

        describe("when util.promisified", function () {
            before(function () {
                if (!utilPromisifyAvailable) {
                    this.skip();
                }
            });

            it("sets timers on instance", function () {
                let resolved = false;
                utilPromisify(this.clock.setTimeout)(100).then(() => {
                    resolved = true;
                });

                return this.clock.tickAsync(100).then(() => {
                    assert.isTrue(resolved);
                });
            });

            it("resolves with the first additional argument to setTimeout", function () {
                let resolvedValue;
                utilPromisify(this.clock.setTimeout)(
                    100,
                    "the first",
                    "the second",
                ).then((value) => {
                    resolvedValue = value;
                });

                return this.clock.tickAsync(100).then(() => {
                    assert.equals(resolvedValue, "the first");
                });
            });
        });
    });

    describe("setImmediate", function () {
        beforeEach(function () {
            if (!setImmediatePresent) {
                this.skip();
            }

            this.clock = FakeTimers.createClock();
        });

        it("returns numeric id or object with numeric id", function () {
            const result = this.clock.setImmediate(NOOP);

            if (typeof result === "object") {
                assert.isNumber(Number(result));
            } else {
                assert.isNumber(result);
            }
        });

        it("calls the given callback immediately", function () {
            const stub = sinon.stub();

            this.clock.setImmediate(stub);
            this.clock.tick(0);

            assert(stub.called);
        });

        it("throws if no arguments", function () {
            const clock = this.clock;

            assert.exception(() => {
                clock.setImmediate();
            });
        });

        it("manages separate timers per clock instance", function () {
            const clock1 = FakeTimers.createClock();
            const clock2 = FakeTimers.createClock();
            const stubs = [sinon.stub(), sinon.stub()];

            clock1.setImmediate(stubs[0]);
            clock2.setImmediate(stubs[1]);
            clock2.tick(0);

            assert.isFalse(stubs[0].called);
            assert(stubs[1].called);
        });

        it("passes extra parameters through to the callback", function () {
            const stub = sinon.stub();

            this.clock.setImmediate(stub, "value1", 2);
            this.clock.tick(1);

            assert(stub.calledWithExactly("value1", 2));
        });

        it("calls the given callback before setTimeout", function () {
            const stub1 = sinon.stub();
            const stub2 = sinon.stub();

            this.clock.setTimeout(stub1, 0);
            this.clock.setImmediate(stub2);
            this.clock.tick(0);

            assert(stub1.calledOnce);
            assert(stub2.calledOnce);
            assert(stub2.calledBefore(stub1));
        });

        it("does not stuck next tick even if nested", function () {
            const clock = this.clock;

            clock.setImmediate(function f() {
                clock.setImmediate(f);
            });

            clock.tick(0);
        });

        describe("when util.promisified", function () {
            before(function () {
                if (!utilPromisifyAvailable) {
                    this.skip();
                }
            });

            it("calls the given callback immediately", function () {
                let resolved = false;
                utilPromisify(this.clock.setImmediate)().then(() => {
                    resolved = true;
                });

                return this.clock.tickAsync(0).then(() => {
                    assert.isTrue(resolved);
                });
            });

            it("resolves with the first argument to setImmediate", function () {
                let resolvedValue;
                utilPromisify(this.clock.setImmediate)(
                    "the first",
                    "the second",
                ).then((value) => {
                    resolvedValue = value;
                });

                return this.clock.tickAsync(0).then(() => {
                    assert.equals(resolvedValue, "the first");
                });
            });
        });
    });

    describe("clearImmediate", function () {
        beforeEach(function () {
            if (!setImmediatePresent) {
                this.skip();
            }

            this.clock = FakeTimers.createClock();
        });

        it("removes immediate callbacks", function () {
            const callback = sinon.stub();

            const id = this.clock.setImmediate(callback);
            this.clock.clearImmediate(id);
            this.clock.tick(1);

            assert.isFalse(callback.called);
        });

        it("does not remove timeout", function () {
            const callback = sinon.stub();

            const id = this.clock.setTimeout(callback, 50);
            assert.exception(
                () => {
                    this.clock.clearImmediate(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setTimeout() but cleared with clearImmediate()",
                },
            );
            this.clock.tick(55);

            assert.isTrue(callback.called);
        });

        it("does not remove interval", function () {
            const callback = sinon.stub();

            const id = this.clock.setInterval(callback, 50);
            assert.exception(
                () => {
                    this.clock.clearImmediate(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setInterval() but cleared with clearImmediate()",
                },
            );
            this.clock.tick(55);

            assert.isTrue(callback.called);
        });
    });

    describe("countTimers", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("return zero for a fresh clock", function () {
            assert.equals(this.clock.countTimers(), 0);
        });

        it("counts remaining timers", function () {
            this.clock.setTimeout(NOOP, 100);
            this.clock.setTimeout(NOOP, 200);
            this.clock.setTimeout(NOOP, 300);
            this.clock.tick(150);
            assert.equals(this.clock.countTimers(), 2);
        });

        it("counts microtasks", function () {
            this.clock.nextTick(NOOP);
            assert.equals(this.clock.countTimers(), 1);
        });
    });

    describe("tick", function () {
        beforeEach(function () {
            this.clock = FakeTimers.install({ now: 0 });
        });

        afterEach(function () {
            this.clock.uninstall();
        });

        it("triggers immediately without specified delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub);

            this.clock.tick(0);

            assert(stub.called);
        });

        it("does not trigger without sufficient delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);
            this.clock.tick(10);

            assert.isFalse(stub.called);
        });

        it("triggers after sufficient delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);
            this.clock.tick(100);

            assert(stub.called);
        });

        it("triggers simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);

            this.clock.tick(100);

            assert(spies[0].called);
            assert(spies[1].called);
        });

        it("triggers multiple simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);
            this.clock.setTimeout(spies[2], 99);
            this.clock.setTimeout(spies[3], 100);

            this.clock.tick(100);

            assert(spies[0].called);
            assert(spies[1].called);
            assert(spies[2].called);
            assert(spies[3].called);
        });

        it("triggers multiple simultaneous timers with zero callAt", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 0);
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            this.clock.tick(10);

            assert(spies[0].called);
            assert(spies[1].called);
            assert(spies[2].called);
        });

        it("waits after setTimeout was called", function () {
            this.clock.tick(100);
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 150);
            this.clock.tick(50);

            assert.isFalse(stub.called);
            this.clock.tick(100);
            assert(stub.called);
        });

        it("mini integration test", function () {
            const stubs = [sinon.stub(), sinon.stub(), sinon.stub()];
            this.clock.setTimeout(stubs[0], 100);
            this.clock.setTimeout(stubs[1], 120);
            this.clock.tick(10);
            this.clock.tick(89);
            assert.isFalse(stubs[0].called);
            assert.isFalse(stubs[1].called);
            this.clock.setTimeout(stubs[2], 20);
            this.clock.tick(1);
            assert(stubs[0].called);
            assert.isFalse(stubs[1].called);
            assert.isFalse(stubs[2].called);
            this.clock.tick(19);
            assert.isFalse(stubs[1].called);
            assert(stubs[2].called);
            this.clock.tick(1);
            assert(stubs[1].called);
        });

        it("triggers even when some throw", function () {
            const clock = this.clock;
            const stubs = [sinon.stub().throws(), sinon.stub()];

            clock.setTimeout(stubs[0], 100);
            clock.setTimeout(stubs[1], 120);

            assert.exception(() => {
                clock.tick(120);
            });

            assert(stubs[0].called);
            assert(stubs[1].called);
        });

        it("calls function with global object or null (strict mode) as this", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();
            clock.setTimeout(stub, 100);

            assert.exception(() => {
                clock.tick(100);
            });

            assert(stub.calledOn(globalThis) || stub.calledOn(null));
        });

        it("triggers in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 13);
            this.clock.setTimeout(spies[1], 11);

            this.clock.tick(15);

            assert(spies[1].calledBefore(spies[0]));
        });

        it("creates updated Date while ticking", function () {
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                spy(Date.now());
            }, 10);

            this.clock.tick(100);

            assert.equals(spy.callCount, 10);
            assert(spy.calledWith(10));
            assert(spy.calledWith(20));
            assert(spy.calledWith(30));
            assert(spy.calledWith(40));
            assert(spy.calledWith(50));
            assert(spy.calledWith(60));
            assert(spy.calledWith(70));
            assert(spy.calledWith(80));
            assert(spy.calledWith(90));
            assert(spy.calledWith(100));
        });

        it("fires timer in intervals of 13", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 13);

            this.clock.tick(500);

            assert.equals(spy.callCount, 38);
        });

        it("fires timer in intervals of '13'", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, "13");

            this.clock.tick(500);

            assert.equals(spy.callCount, 38);
        });

        it("fires timers in correct order", function () {
            const spy13 = sinon.spy();
            const spy10 = sinon.spy();

            this.clock.setInterval(() => {
                spy13(Date.now());
            }, 13);

            this.clock.setInterval(() => {
                spy10(Date.now());
            }, 10);

            this.clock.tick(500);

            assert.equals(spy13.callCount, 38);
            assert.equals(spy10.callCount, 50);

            assert(spy13.calledWith(416));
            assert(spy10.calledWith(320));

            assert(spy10.getCall(0).calledBefore(spy13.getCall(0)));
            assert(spy10.getCall(4).calledBefore(spy13.getCall(3)));
        });

        it("triggers timeouts and intervals in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setInterval(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            this.clock.tick(100);

            assert(spies[0].calledBefore(spies[1]));
            assert.equals(spies[0].callCount, 10);
            assert.equals(spies[1].callCount, 1);
        });

        it("does not fire canceled intervals", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    clearInterval(id);
                }
            });

            id = this.clock.setInterval(callback, 10);
            this.clock.tick(100);

            assert.equals(callback.callCount, 3);
        });

        it("passes 8 seconds", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 4000);

            this.clock.tick("08");

            assert.equals(spy.callCount, 2);
        });

        it("passes 1 minute", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 6000);

            this.clock.tick("01:00");

            assert.equals(spy.callCount, 10);
        });

        it("passes 2 hours, 34 minutes and 10 seconds", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);

            this.clock.tick("02:34:10");

            assert.equals(spy.callCount, 925);
        });

        it("throws for invalid format", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;

            assert.exception(() => {
                test.clock.tick("12:02:34:10");
            });

            assert.equals(spy.callCount, 0);
        });

        it("throws for invalid minutes", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;

            assert.exception(() => {
                test.clock.tick("67:10");
            });

            assert.equals(spy.callCount, 0);
        });

        it("throws for negative minutes", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;

            assert.exception(() => {
                test.clock.tick("-7:10");
            });

            assert.equals(spy.callCount, 0);
        });

        it("treats missing argument as 0", function () {
            this.clock.tick();

            assert.equals(this.clock.now, 0);
        });

        it("fires nested setTimeout calls properly", function () {
            let i = 0;
            const clock = this.clock;

            const callback = function () {
                ++i;
                clock.setTimeout(() => {
                    callback();
                }, 100);
            };

            callback();

            clock.tick(1000);

            assert.equals(i, 11);
        });

        it("does not silently catch errors", function () {
            const clock = this.clock;

            clock.setTimeout(() => {
                throw new Error("oh no!");
            }, 1000);

            assert.exception(() => {
                clock.tick(1000);
            });
        });

        it("returns the current now value", function () {
            const clock = this.clock;
            const value = clock.tick(200);
            assert.equals(clock.now, value);
        });

        it("is not influenced by forward system clock changes", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() + 1000);
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            clock.tick(1990);
            assert.equals(stub.callCount, 0);
            clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("is not influenced by forward system clock changes 2", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() - 1000);
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            clock.tick(1990);
            assert.equals(stub.callCount, 0);
            clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("is not influenced by forward system clock changes when an error is thrown", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() + 1000);
                throw new Error();
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            assert.exception(() => {
                clock.tick(1990);
            });
            assert.equals(stub.callCount, 0);
            clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("is not influenced by forward system clock changes when an error is thrown 2", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() - 1000);
                throw new Error();
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            assert.exception(() => {
                clock.tick(1990);
            });
            assert.equals(stub.callCount, 0);
            clock.tick(20);
            assert.equals(stub.callCount, 1);
        });

        it("throws on negative ticks", function () {
            const clock = this.clock;

            assert.exception(
                () => {
                    clock.tick(-500);
                },
                { message: "Negative ticks are not supported" },
            );
        });

        it("throws on NaN ticks", function () {
            const clock = this.clock;

            assert.exception(
                () => {
                    clock.tick(NaN);
                },
                { message: "NaN ticks are not supported" },
            );
            assert.equals(clock.now, 0);
        });

        it("preserves timer ordering when timers are scheduled from nested zero-delay timers", function () {
            const log = [];
            this.clock.setTimeout(() => {
                log.push("A");
                this.clock.setTimeout(() => {
                    log.push("C");
                }, 0);
            }, 0);
            this.clock.setTimeout(() => {
                log.push("B");
            }, 0);

            this.clock.tick(0);
            assert.equals(log, ["A", "B"]);
            this.clock.tick(1);
            assert.equals(log, ["A", "B", "C"]);
        });

        it("preserves timer ordering when timers are scheduled from promises", async function () {
            if (typeof Promise === "undefined") {
                return;
            }
            const log = [];
            this.clock.setTimeout(() => {
                log.push("A");
                Promise.resolve().then(() => {
                    log.push("P1");
                    this.clock.setTimeout(() => {
                        log.push("C");
                    }, 0);
                });
            }, 0);
            this.clock.setTimeout(() => {
                log.push("B");
            }, 0);

            await this.clock.tickAsync(0);
            assert.equals(log, ["A", "P1", "B"]);
            await this.clock.tickAsync(1);
            assert.equals(log, ["A", "P1", "B", "C"]);
        });

        it("forward setSystemTime during a timer callback", function () {
            const log = [];
            this.clock.setTimeout(() => {
                log.push("A");
                this.clock.setSystemTime(100);
            }, 10);
            this.clock.setTimeout(() => {
                log.push("B");
            }, 20);

            this.clock.tick(200);
            assert.equals(log, ["A", "B"]);
            assert.equals(this.clock.now, 290);
        });

        it("forward setSystemTime during a promise/microtask callback", async function () {
            if (typeof Promise === "undefined") {
                return;
            }
            const log = [];
            this.clock.setTimeout(() => {
                log.push("A");
                Promise.resolve().then(() => {
                    log.push("P1");
                    this.clock.setSystemTime(100);
                });
            }, 10);
            this.clock.setTimeout(() => {
                log.push("B");
            }, 20);

            await this.clock.tickAsync(200);
            assert.equals(log, ["A", "P1", "B"]);
            assert.equals(this.clock.now, 290);
        });

        it("thrown error during tick with additional timers still in range", function () {
            const log = [];
            this.clock.setTimeout(() => {
                log.push("A");
                throw new Error("BOOM");
            }, 10);
            this.clock.setTimeout(() => {
                log.push("B");
            }, 20);

            assert.exception(
                () => {
                    this.clock.tick(100);
                },
                { message: "BOOM" },
            );

            assert.equals(log, ["A", "B"]);
            assert.equals(this.clock.now, 100);
        });

        it("promise settlement ordering relative to later timers in async mode", async function () {
            if (typeof Promise === "undefined") {
                return;
            }
            const log = [];
            this.clock.setTimeout(() => {
                log.push("T1");
                Promise.resolve().then(() => log.push("P1"));
            }, 10);
            this.clock.setTimeout(() => {
                log.push("T2");
            }, 20);

            await this.clock.tickAsync(30);
            assert.equals(log, ["T1", "P1", "T2"]);
        });
    });

    describe("tickAsync", function () {
        before(function () {
            if (!promisePresent) {
                this.skip();
            }
        });

        beforeEach(function () {
            this.clock = FakeTimers.install();
        });

        afterEach(function () {
            this.clock.uninstall();
        });

        it("triggers immediately without specified delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub);

            return this.clock.tickAsync(0).then(() => {
                assert(stub.called);
            });
        });

        it("does not trigger without sufficient delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);

            return this.clock.tickAsync(10).then(() => {
                assert.isFalse(stub.called);
            });
        });

        it("triggers after sufficient delay", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(stub.called);
            });
        });

        it("triggers simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("triggers multiple simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);
            this.clock.setTimeout(spies[2], 99);
            this.clock.setTimeout(spies[3], 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
                assert(spies[2].called);
                assert(spies[3].called);
            });
        });

        it("triggers multiple simultaneous timers with zero callAt", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 0);
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            return this.clock.tickAsync(10).then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
                assert(spies[2].called);
            });
        });

        it("triggers multiple simultaneous timers with zero callAt created in promises", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    globalThis.Promise.resolve().then(() => {
                        test.clock.setTimeout(spies[1], 0);
                    });
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            return this.clock.tickAsync(10).then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
                assert(spies[2].called);
            });
        });

        it("waits after setTimeout was called", function () {
            const clock = this.clock;
            const stub = sinon.stub();

            return clock
                .tickAsync(100)
                .then(() => {
                    clock.setTimeout(stub, 150);
                    return clock.tickAsync(50);
                })
                .then(() => {
                    assert.isFalse(stub.called);
                    return clock.tickAsync(100);
                })
                .then(() => {
                    assert(stub.called);
                });
        });

        it("mini integration test", function () {
            const clock = this.clock;
            const stubs = [sinon.stub(), sinon.stub(), sinon.stub()];
            clock.setTimeout(stubs[0], 100);
            clock.setTimeout(stubs[1], 120);

            return clock
                .tickAsync(10)
                .then(() => clock.tickAsync(89))
                .then(() => {
                    assert.isFalse(stubs[0].called);
                    assert.isFalse(stubs[1].called);
                    clock.setTimeout(stubs[2], 20);
                    return clock.tickAsync(1);
                })
                .then(() => {
                    assert(stubs[0].called);
                    assert.isFalse(stubs[1].called);
                    assert.isFalse(stubs[2].called);
                    return clock.tickAsync(19);
                })
                .then(() => {
                    assert.isFalse(stubs[1].called);
                    assert(stubs[2].called);
                    return clock.tickAsync(1);
                })
                .then(() => {
                    assert(stubs[1].called);
                });
        });

        it("triggers even when some throw", function () {
            const clock = this.clock;
            const stubs = [sinon.stub().throws(), sinon.stub()];
            const catchSpy = sinon.spy();

            clock.setTimeout(stubs[0], 100);
            clock.setTimeout(stubs[1], 120);

            return clock
                .tickAsync(120)
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert(stubs[0].called);
                    assert(stubs[1].called);
                });
        });

        it("calls function with global object or null (strict mode) as this", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();
            const catchSpy = sinon.spy();
            clock.setTimeout(stub, 100);

            return clock
                .tickAsync(100)
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert(stub.calledOn(globalThis) || stub.calledOn(null));
                });
        });

        it("triggers in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 13);
            this.clock.setTimeout(spies[1], 11);

            return this.clock.tickAsync(15).then(() => {
                assert(spies[1].calledBefore(spies[0]));
            });
        });

        it("creates updated Date while ticking", function () {
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                spy(Date.now());
            }, 10);

            return this.clock.tickAsync(100).then(() => {
                assert.equals(spy.callCount, 10);
                assert(spy.calledWith(10));
                assert(spy.calledWith(20));
                assert(spy.calledWith(30));
                assert(spy.calledWith(40));
                assert(spy.calledWith(50));
                assert(spy.calledWith(60));
                assert(spy.calledWith(70));
                assert(spy.calledWith(80));
                assert(spy.calledWith(90));
                assert(spy.calledWith(100));
            });
        });

        it("creates updated Date while ticking promises", function () {
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                globalThis.Promise.resolve().then(() => {
                    spy(Date.now());
                });
            }, 10);

            return this.clock.tickAsync(100).then(() => {
                assert.equals(spy.callCount, 10);
                assert(spy.calledWith(10));
                assert(spy.calledWith(20));
                assert(spy.calledWith(30));
                assert(spy.calledWith(40));
                assert(spy.calledWith(50));
                assert(spy.calledWith(60));
                assert(spy.calledWith(70));
                assert(spy.calledWith(80));
                assert(spy.calledWith(90));
                assert(spy.calledWith(100));
            });
        });

        it("fires timer in intervals of 13", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 13);

            return this.clock.tickAsync(500).then(() => {
                assert.equals(spy.callCount, 38);
            });
        });

        it("fires timers in correct order", function () {
            const spy13 = sinon.spy();
            const spy10 = sinon.spy();

            this.clock.setInterval(() => {
                spy13(Date.now());
            }, 13);

            this.clock.setInterval(() => {
                spy10(Date.now());
            }, 10);

            return this.clock.tickAsync(500).then(() => {
                assert.equals(spy13.callCount, 38);
                assert.equals(spy10.callCount, 50);

                assert(spy13.calledWith(416));
                assert(spy10.calledWith(320));

                assert(spy10.getCall(0).calledBefore(spy13.getCall(0)));
                assert(spy10.getCall(4).calledBefore(spy13.getCall(3)));
            });
        });

        it("fires promise timers in correct order", function () {
            const spy13 = sinon.spy();
            const spy10 = sinon.spy();

            this.clock.setInterval(() => {
                globalThis.Promise.resolve().then(() => {
                    spy13(Date.now());
                });
            }, 13);

            this.clock.setInterval(() => {
                globalThis.Promise.resolve().then(() => {
                    spy10(Date.now());
                });
            }, 10);

            return this.clock.tickAsync(500).then(() => {
                assert.equals(spy13.callCount, 38);
                assert.equals(spy10.callCount, 50);

                assert(spy13.calledWith(416));
                assert(spy10.calledWith(320));

                assert(spy10.getCall(0).calledBefore(spy13.getCall(0)));
                assert(spy10.getCall(4).calledBefore(spy13.getCall(3)));
            });
        });

        it("triggers timeouts and intervals in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setInterval(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].calledBefore(spies[1]));
                assert.equals(spies[0].callCount, 10);
                assert.equals(spies[1].callCount, 1);
            });
        });

        it("does not fire canceled intervals", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    clearInterval(id);
                }
            });

            id = this.clock.setInterval(callback, 10);
            return this.clock.tickAsync(100).then(() => {
                assert.equals(callback.callCount, 3);
            });
        });

        it("does not fire intervals canceled in a promise", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    globalThis.Promise.resolve().then(() => {
                        clearInterval(id);
                    });
                }
            });

            id = this.clock.setInterval(callback, 10);
            return this.clock.tickAsync(100).then(() => {
                assert.equals(callback.callCount, 3);
            });
        });

        it("passes 8 seconds", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 4000);

            return this.clock.tickAsync("08").then(() => {
                assert.equals(spy.callCount, 2);
            });
        });

        it("passes 1 minute", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 6000);

            return this.clock.tickAsync("01:00").then(() => {
                assert.equals(spy.callCount, 10);
            });
        });

        it("passes 2 hours, 34 minutes and 10 seconds", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 100000);

            return this.clock.tickAsync("02:34:10").then(() => {
                assert.equals(spy.callCount, 92);
            });
        });

        it("throws for invalid format", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;
            const catchSpy = sinon.spy();

            return test.clock
                .tickAsync("12:02:34:10")
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert.equals(spy.callCount, 0);
                });
        });

        it("throws for invalid minutes", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;
            const catchSpy = sinon.spy();

            return test.clock
                .tickAsync("67:10")
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert.equals(spy.callCount, 0);
                });
        });

        it("throws for negative minutes", function () {
            const spy = sinon.spy();
            this.clock.setInterval(spy, 10000);
            const test = this;
            const catchSpy = sinon.spy();

            return test.clock
                .tickAsync("-7:10")
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert.equals(spy.callCount, 0);
                });
        });

        it("rejects on NaN ticks", async function () {
            const error = await this.clock.tickAsync(NaN).catch((e) => e);

            assert.equals(error.message, "NaN ticks are not supported");
        });

        it("treats missing argument as 0", function () {
            const clock = this.clock;
            return this.clock.tickAsync().then(() => {
                assert.equals(clock.now, 0);
            });
        });

        it("fires nested setTimeout calls properly", function () {
            let i = 0;
            const clock = this.clock;

            const callback = function () {
                ++i;
                clock.setTimeout(() => {
                    callback();
                }, 100);
            };

            callback();

            return clock.tickAsync(1000).then(() => {
                assert.equals(i, 11);
            });
        });

        it("fires nested setTimeout calls in user-created promises properly", function () {
            let i = 0;
            const clock = this.clock;

            const callback = function () {
                globalThis.Promise.resolve().then(() => {
                    ++i;
                    clock.setTimeout(() => {
                        globalThis.Promise.resolve().then(() => {
                            callback();
                        });
                    }, 100);
                });
            };

            callback();

            return clock.tickAsync(1000).then(() => {
                assert.equals(i, 11);
            });
        });

        it("does not silently catch errors", function () {
            const clock = this.clock;
            const catchSpy = sinon.spy();

            clock.setTimeout(() => {
                throw new Error("oh no!");
            }, 1000);

            return clock
                .tickAsync(1000)
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                });
        });

        it("returns the current now value", function () {
            const clock = this.clock;
            return clock.tickAsync(200).then((value) => {
                assert.equals(clock.now, value);
            });
        });

        it("is not influenced by forward system clock changes", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() + 1000);
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            return clock
                .tickAsync(1990)
                .then(() => {
                    assert.equals(stub.callCount, 0);
                    return clock.tickAsync(20);
                })
                .then(() => {
                    assert.equals(stub.callCount, 1);
                });
        });

        it("is not influenced by forward system clock changes in promises", function () {
            const clock = this.clock;
            const callback = function () {
                globalThis.Promise.resolve().then(() => {
                    clock.setSystemTime(new clock.Date().getTime() + 1000);
                });
            };
            const stub = sinon.stub();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            return clock
                .tickAsync(1990)
                .then(() => {
                    assert.equals(stub.callCount, 0);
                    return clock.tickAsync(20);
                })
                .then(() => {
                    assert.equals(stub.callCount, 1);
                });
        });

        it("is not influenced by forward system clock changes when an error is thrown", function () {
            const clock = this.clock;
            const callback = function () {
                clock.setSystemTime(new clock.Date().getTime() + 1000);
                throw new Error();
            };
            const stub = sinon.stub();
            const catchSpy = sinon.spy();
            clock.setTimeout(callback, 1000);
            clock.setTimeout(stub, 2000);
            return clock
                .tickAsync(1990)
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    assert.equals(stub.callCount, 0);
                    return clock.tickAsync(20);
                })
                .then(() => {
                    assert.equals(stub.callCount, 1);
                });
        });

        it("should settle user-created promises", function () {
            const spy = sinon.spy();

            setTimeout(() => {
                globalThis.Promise.resolve().then(spy);
            }, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle chained user-created promises", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy()];

            setTimeout(() => {
                globalThis.Promise.resolve()
                    .then(spies[0])
                    .then(spies[1])
                    .then(spies[2]);
            }, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].calledOnce);
                assert(spies[1].calledOnce);
                assert(spies[2].calledOnce);
            });
        });

        it("should settle multiple user-created promises", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy()];

            setTimeout(() => {
                globalThis.Promise.resolve().then(spies[0]);
                globalThis.Promise.resolve().then(spies[1]);
                globalThis.Promise.resolve().then(spies[2]);
            }, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].calledOnce);
                assert(spies[1].calledOnce);
                assert(spies[2].calledOnce);
            });
        });

        it("should settle nested user-created promises", function () {
            const spy = sinon.spy();

            setTimeout(() => {
                globalThis.Promise.resolve().then(() => {
                    globalThis.Promise.resolve().then(() => {
                        globalThis.Promise.resolve().then(spy);
                    });
                });
            }, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle user-created promises even if some throw", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy(), sinon.spy()];

            setTimeout(() => {
                globalThis.Promise.reject().then(spies[0]).catch(spies[1]);
                globalThis.Promise.resolve().then(spies[2]).catch(spies[3]);
            }, 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].notCalled);
                assert(spies[1].calledOnce);
                assert(spies[2].calledOnce);
                assert(spies[3].notCalled);
            });
        });

        it("should settle user-created promises before calling more timeouts", function () {
            const spies = [sinon.spy(), sinon.spy()];

            setTimeout(() => {
                globalThis.Promise.resolve().then(spies[0]);
            }, 100);

            setTimeout(spies[1], 200);

            return this.clock.tickAsync(200).then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should settle local promises before calling timeouts", function () {
            const spies = [sinon.spy(), sinon.spy()];

            globalThis.Promise.resolve().then(spies[0]);

            setTimeout(spies[1], 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should settle local nested promises before calling timeouts", function () {
            const spies = [sinon.spy(), sinon.spy()];

            globalThis.Promise.resolve().then(() => {
                globalThis.Promise.resolve().then(() => {
                    globalThis.Promise.resolve().then(spies[0]);
                });
            });

            setTimeout(spies[1], 100);

            return this.clock.tickAsync(100).then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });
    });

    describe("next", function () {
        beforeEach(function () {
            this.clock = FakeTimers.install({ now: 0 });
        });

        afterEach(function () {
            this.clock.uninstall();
        });

        it("triggers the next timer", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);

            this.clock.next();

            assert(stub.called);
        });

        it("does not trigger simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);

            this.clock.next();

            assert(spies[0].called);
            assert.isFalse(spies[1].called);
        });

        it("subsequent calls trigger simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);
            this.clock.setTimeout(spies[2], 99);
            this.clock.setTimeout(spies[3], 100);

            this.clock.next();
            assert(spies[2].called);
            assert.isFalse(spies[0].called);
            assert.isFalse(spies[1].called);
            assert.isFalse(spies[3].called);

            this.clock.next();
            assert(spies[0].called);
            assert.isFalse(spies[1].called);
            assert.isFalse(spies[3].called);

            this.clock.next();
            assert(spies[1].called);
            assert.isFalse(spies[3].called);

            this.clock.next();
            assert(spies[3].called);
        });

        it("subsequent calls triggers simultaneous timers with zero callAt", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 0);
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            this.clock.next();
            assert(spies[0].called);
            assert.isFalse(spies[1].called);

            this.clock.next();
            assert(spies[1].called);

            this.clock.next();
            assert(spies[2].called);
        });

        it("throws exception thrown by timer", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();

            clock.setTimeout(stub, 100);

            assert.exception(() => {
                clock.next();
            });

            assert(stub.called);
        });

        it("calls function with global object or null (strict mode) as this", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();
            clock.setTimeout(stub, 100);

            assert.exception(() => {
                clock.next();
            });

            assert(stub.calledOn(globalThis) || stub.calledOn(null));
        });

        it("subsequent calls trigger in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 13);
            this.clock.setTimeout(spies[1], 11);

            this.clock.next();
            this.clock.next();

            assert(spies[1].calledBefore(spies[0]));
        });

        it("subsequent calls create updated Date", function () {
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                spy(Date.now());
            }, 10);

            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();

            assert.equals(spy.callCount, 10);
            assert(spy.calledWith(10));
            assert(spy.calledWith(20));
            assert(spy.calledWith(30));
            assert(spy.calledWith(40));
            assert(spy.calledWith(50));
            assert(spy.calledWith(60));
            assert(spy.calledWith(70));
            assert(spy.calledWith(80));
            assert(spy.calledWith(90));
            assert(spy.calledWith(100));
        });

        it("subsequent calls trigger timeouts and intervals in the order scheduled", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setInterval(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();

            assert(spies[0].calledBefore(spies[1]));
            assert.equals(spies[0].callCount, 5);
            assert.equals(spies[1].callCount, 1);
        });

        it("subsequent calls do not fire canceled intervals", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    clearInterval(id);
                }
            });

            id = this.clock.setInterval(callback, 10);
            this.clock.next();
            this.clock.next();
            this.clock.next();
            this.clock.next();

            assert.equals(callback.callCount, 3);
        });

        it("advances the clock based on when the timer was supposed to be called", function () {
            const clock = this.clock;
            clock.setTimeout(sinon.spy(), 55);
            clock.next();
            assert.equals(clock.now, 55);
        });

        it("returns the current now value", function () {
            const clock = this.clock;
            clock.setTimeout(sinon.spy(), 55);
            const value = clock.next();
            assert.equals(clock.now, value);
        });
    });

    describe("nextAsync", function () {
        before(function () {
            if (!promisePresent) {
                this.skip();
            }
        });

        beforeEach(function () {
            this.clock = FakeTimers.install();
        });

        afterEach(function () {
            this.clock.uninstall();
        });

        it("preserves error propagation", async function () {
            this.clock.setTimeout(() => {
                throw new Error("BOOM");
            }, 10);

            try {
                await this.clock.nextAsync();
                throw new Error("Should have thrown");
            } catch (e) {
                assert.equals(e.message, "BOOM");
            }
            assert.equals(this.clock.now, 10);
        });

        it("runs jobs queued by the fired timer, like next()", async function () {
            const clock = this.clock;
            let ran = 0;
            clock.setTimeout(() => {
                clock.queueMicrotask(() => {
                    ran += 1;
                });
            }, 10);

            await clock.nextAsync();

            assert.equals(ran, 1);
            assert.equals(clock.countTimers(), 0);
        });

        it("does not fire a timer cleared by a job of the previous timer", async function () {
            const clock = this.clock;
            const stub = sinon.stub();
            const second = clock.setTimeout(stub, 20);
            clock.setTimeout(() => {
                clock.queueMicrotask(() => {
                    clock.clearTimeout(second);
                });
            }, 10);

            await clock.nextAsync();
            await clock.nextAsync();

            assert(stub.notCalled);
            assert.equals(clock.countTimers(), 0);
        });

        it("stays side-effect free when no timers", async function () {
            const now = this.clock.now;
            await this.clock.nextAsync();
            assert.equals(this.clock.now, now);
        });

        it("triggers the next timer", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100);

            return this.clock.nextAsync().then(() => {
                assert(stub.called);
            });
        });

        it("does not trigger simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);

            return this.clock.nextAsync().then(() => {
                assert(spies[0].called);
                assert.isFalse(spies[1].called);
            });
        });

        it("subsequent calls trigger simultaneous timers", function () {
            const spies = [sinon.spy(), sinon.spy(), sinon.spy(), sinon.spy()];
            const clock = this.clock;
            this.clock.setTimeout(spies[0], 100);
            this.clock.setTimeout(spies[1], 100);
            this.clock.setTimeout(spies[2], 99);
            this.clock.setTimeout(spies[3], 100);

            return this.clock
                .nextAsync()
                .then(() => {
                    assert(spies[2].called);
                    assert.isFalse(spies[0].called);
                    assert.isFalse(spies[1].called);
                    assert.isFalse(spies[3].called);
                    return clock.nextAsync();
                })
                .then(() => {
                    assert(spies[0].called);
                    assert.isFalse(spies[1].called);
                    assert.isFalse(spies[3].called);

                    return clock.nextAsync();
                })
                .then(() => {
                    assert(spies[1].called);
                    assert.isFalse(spies[3].called);

                    return clock.nextAsync();
                })
                .then(() => {
                    assert(spies[3].called);
                });
        });

        it("subsequent calls triggers simultaneous timers with zero callAt", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 0);
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            return this.clock
                .nextAsync()
                .then(() => {
                    assert(spies[0].called);
                    assert.isFalse(spies[1].called);

                    return test.clock.nextAsync();
                })
                .then(() => {
                    assert(spies[1].called);

                    return test.clock.nextAsync();
                })
                .then(() => {
                    assert(spies[2].called);
                });
        });

        it("subsequent calls in promises triggers simultaneous timers with zero callAt", function () {
            const test = this;
            const spies = [
                sinon.spy(() => {
                    globalThis.Promise.resolve().then(() => {
                        test.clock.setTimeout(spies[1], 0);
                    });
                }),
                sinon.spy(),
                sinon.spy(),
            ];

            // First spy calls another setTimeout with delay=0
            this.clock.setTimeout(spies[0], 0);
            this.clock.setTimeout(spies[2], 10);

            return this.clock
                .nextAsync()
                .then(() => {
                    assert(spies[0].called);
                    assert.isFalse(spies[1].called);

                    return test.clock.nextAsync();
                })
                .then(() => {
                    assert(spies[1].called);

                    return test.clock.nextAsync();
                })
                .then(() => {
                    assert(spies[2].called);
                });
        });

        it("throws exception thrown by timer", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();
            const catchSpy = sinon.spy();

            clock.setTimeout(stub, 100);

            return clock
                .nextAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);

                    assert(stub.called);
                });
        });

        it("calls function with global object or null (strict mode) as this", function () {
            const clock = this.clock;
            const stub = sinon.stub().throws();
            const catchSpy = sinon.spy();
            clock.setTimeout(stub, 100);

            return clock
                .nextAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);

                    assert(stub.calledOn(globalThis) || stub.calledOn(null));
                });
        });

        it("subsequent calls trigger in the order scheduled", function () {
            const clock = this.clock;
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 13);
            this.clock.setTimeout(spies[1], 11);

            return this.clock
                .nextAsync()
                .then(() => clock.nextAsync())
                .then(() => {
                    assert(spies[1].calledBefore(spies[0]));
                });
        });

        it("subsequent calls create updated Date", function () {
            const clock = this.clock;
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                spy(Date.now());
            }, 10);

            return this.clock
                .nextAsync()
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(() => {
                    assert.equals(spy.callCount, 10);
                    assert(spy.calledWith(10));
                    assert(spy.calledWith(20));
                    assert(spy.calledWith(30));
                    assert(spy.calledWith(40));
                    assert(spy.calledWith(50));
                    assert(spy.calledWith(60));
                    assert(spy.calledWith(70));
                    assert(spy.calledWith(80));
                    assert(spy.calledWith(90));
                    assert(spy.calledWith(100));
                });
        });

        it("subsequent calls in promises create updated Date", function () {
            const clock = this.clock;
            const spy = sinon.spy();

            this.clock.setInterval(() => {
                globalThis.Promise.resolve().then(() => {
                    spy(Date.now());
                });
            }, 10);

            return this.clock
                .nextAsync()
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(() => {
                    assert.equals(spy.callCount, 10);
                    assert(spy.calledWith(10));
                    assert(spy.calledWith(20));
                    assert(spy.calledWith(30));
                    assert(spy.calledWith(40));
                    assert(spy.calledWith(50));
                    assert(spy.calledWith(60));
                    assert(spy.calledWith(70));
                    assert(spy.calledWith(80));
                    assert(spy.calledWith(90));
                    assert(spy.calledWith(100));
                });
        });

        it("subsequent calls trigger timeouts and intervals in the order scheduled", function () {
            const clock = this.clock;
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setInterval(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return this.clock
                .nextAsync()
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(() => {
                    assert(spies[0].calledBefore(spies[1]));
                    assert.equals(spies[0].callCount, 5);
                    assert.equals(spies[1].callCount, 1);
                });
        });

        it("subsequent calls do not fire canceled intervals", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const clock = this.clock;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    clearInterval(id);
                }
            });

            id = this.clock.setInterval(callback, 10);
            return this.clock
                .nextAsync()
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(() => {
                    assert.equals(callback.callCount, 3);
                });
        });

        it("subsequent calls do not fire intervals canceled in promises", function () {
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const clock = this.clock;
            const callback = sinon.spy(() => {
                if (callback.callCount === 3) {
                    globalThis.Promise.resolve().then(() => {
                        clearInterval(id);
                    });
                }
            });

            id = this.clock.setInterval(callback, 10);
            return this.clock
                .nextAsync()
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(clock.nextAsync)
                .then(() => {
                    assert.equals(callback.callCount, 3);
                });
        });

        it("advances the clock based on when the timer was supposed to be called", function () {
            const clock = this.clock;
            clock.setTimeout(sinon.spy(), 55);
            return clock.nextAsync().then(() => {
                assert.equals(clock.now, 55);
            });
        });

        it("returns the current now value", function () {
            const clock = this.clock;
            clock.setTimeout(sinon.spy(), 55);
            return clock.nextAsync().then((value) => {
                assert.equals(clock.now, value);
            });
        });

        it("should settle user-created promises", function () {
            const spy = sinon.spy();

            setTimeout(() => {
                globalThis.Promise.resolve().then(spy);
            }, 55);

            return this.clock.nextAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle nested user-created promises", function () {
            const spy = sinon.spy();

            setTimeout(() => {
                globalThis.Promise.resolve().then(() => {
                    globalThis.Promise.resolve().then(() => {
                        globalThis.Promise.resolve().then(spy);
                    });
                });
            }, 55);

            return this.clock.nextAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle local promises before firing timers", function () {
            const spies = [sinon.spy(), sinon.spy()];

            globalThis.Promise.resolve().then(spies[0]);

            setTimeout(spies[1], 55);

            return this.clock.nextAsync().then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });
    });

    describe("runAll", function () {
        it("if there are no timers just return", function () {
            this.clock = FakeTimers.createClock();
            this.clock.runAll();
        });

        it("runs all timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            this.clock.runAll();

            assert(spies[0].called);
            assert(spies[1].called);
        });

        it("new timers added while running are also run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 50);
                }),
                sinon.spy(),
            ];

            // Spy calls another setTimeout
            this.clock.setTimeout(spies[0], 10);

            this.clock.runAll();

            assert(spies[0].called);
            assert(spies[1].called);
        });

        it("throws before allowing infinite recursion", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const recursiveCallback = function () {
                test.clock.setTimeout(recursiveCallback, 10);
            };

            this.clock.setTimeout(recursiveCallback, 10);

            assert.exception(() => {
                test.clock.runAll();
            });
        });

        it("the loop limit can be set when creating a clock", function () {
            this.clock = FakeTimers.createClock(0, 1);
            const test = this;

            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            assert.exception(() => {
                test.clock.runAll();
            });
        });

        it("the loop limit can be set when installing a clock", function () {
            this.clock = FakeTimers.install({ loopLimit: 1 });
            const test = this;

            const spies = [sinon.spy(), sinon.spy()];
            setTimeout(spies[0], 10);
            setTimeout(spies[1], 50);

            assert.exception(() => {
                test.clock.runAll();
            });

            this.clock.uninstall();
        });
    });

    describe("runAllAsync", function () {
        before(function () {
            if (!promisePresent) {
                this.skip();
            }
        });

        it("settles local promises before later timers", async function () {
            this.clock = FakeTimers.install({ now: 0 });
            const log = [];
            this.clock.setTimeout(() => {
                log.push("T1");
                Promise.resolve().then(() => log.push("P1"));
            }, 10);
            this.clock.setTimeout(() => {
                log.push("T2");
            }, 20);

            await this.clock.runAllAsync();
            assert.equals(log, ["T1", "P1", "T2"]);
            this.clock.uninstall();
        });

        it("stays side-effect free when no timers", async function () {
            this.clock = FakeTimers.createClock();
            const now = this.clock.now;
            await this.clock.runAllAsync();
            assert.equals(this.clock.now, now);
        });

        it("if there are no timers just return", function () {
            this.clock = FakeTimers.createClock();
            return this.clock.runAllAsync();
        });

        it("runs all timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return this.clock.runAllAsync().then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("new timers added while running are also run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 50);
                }),
                sinon.spy(),
            ];

            // Spy calls another setTimeout
            this.clock.setTimeout(spies[0], 10);

            return this.clock.runAllAsync().then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("new timers added in promises while running are also run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(() => {
                    globalThis.Promise.resolve().then(() => {
                        test.clock.setTimeout(spies[1], 50);
                    });
                }),
                sinon.spy(),
            ];

            // Spy calls another setTimeout
            this.clock.setTimeout(spies[0], 10);

            return this.clock.runAllAsync().then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("throws before allowing infinite recursion", function () {
            this.clock = FakeTimers.createClock(0, 100);
            const test = this;
            const recursiveCallback = function () {
                test.clock.setTimeout(recursiveCallback, 10);
            };
            const catchSpy = sinon.spy();

            this.clock.setTimeout(recursiveCallback, 10);

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                });
        });

        it("throws before allowing infinite recursion from promises", function () {
            this.clock = FakeTimers.createClock(0, 100);
            const test = this;
            const recursiveCallback = function () {
                globalThis.Promise.resolve().then(() => {
                    test.clock.setTimeout(recursiveCallback, 10);
                });
            };
            const catchSpy = sinon.spy();

            this.clock.setTimeout(recursiveCallback, 10);

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                });
        });

        it("the loop limit can be set when creating a clock", function () {
            this.clock = FakeTimers.createClock(0, 1);
            const test = this;
            const catchSpy = sinon.spy();

            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                });
        });

        it("the loop limit can be set when installing a clock", function () {
            this.clock = FakeTimers.install({ loopLimit: 1 });
            const test = this;
            const catchSpy = sinon.spy();

            const spies = [sinon.spy(), sinon.spy()];
            setTimeout(spies[0], 10);
            setTimeout(spies[1], 50);

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);

                    test.clock.uninstall();
                });
        });

        it("should settle user-created promises", function () {
            this.clock = FakeTimers.createClock();
            const spy = sinon.spy();

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(spy);
            }, 55);

            return this.clock.runAllAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle nested user-created promises", function () {
            this.clock = FakeTimers.createClock();
            const spy = sinon.spy();

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(() => {
                    globalThis.Promise.resolve().then(() => {
                        globalThis.Promise.resolve().then(spy);
                    });
                });
            }, 55);

            return this.clock.runAllAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle local promises before firing timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];

            globalThis.Promise.resolve().then(spies[0]);

            this.clock.setTimeout(spies[1], 55);

            return this.clock.runAllAsync().then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should settle user-created promises before firing more timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(spies[0]);
            }, 55);

            this.clock.setTimeout(spies[1], 75);

            return this.clock.runAllAsync().then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should run micro-tasks scheduled between timers", async function () {
            const clock = FakeTimers.createClock();
            const fake = sinon.fake();

            clock.setTimeout(() => {
                fake(2);
                clock.queueMicrotask(() => fake(3));
            }, 0);
            clock.setTimeout(() => {
                fake(4);
                clock.queueMicrotask(() => fake(5));
            }, 0);
            clock.queueMicrotask(() => fake(1));

            await clock.runAllAsync();
            assert.equals(fake.args[0][0], 1);
            assert.equals(fake.args[1][0], 2);
            assert.equals(fake.args[2][0], 3);
            assert.equals(fake.args[3][0], 4);
            assert.equals(fake.args[4][0], 5);
        });

        it("should run micro-tasks also when no timers have been scheduled", async function () {
            const clock = FakeTimers.createClock();
            const fake = sinon.fake();

            clock.queueMicrotask(() => fake(1));

            await clock.runAllAsync();
            assert.equals(fake.args[0][0], 1);
        });
    });

    describe("runToLast", function () {
        it("returns current time when there are no timers", function () {
            this.clock = FakeTimers.createClock();

            const time = this.clock.runToLast();

            assert.equals(time, 0);
        });

        it("runs all existing timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            this.clock.runToLast();

            assert(spies[0].called);
            assert(spies[1].called);
        });

        it("returns time of the last timer", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            const time = this.clock.runToLast();

            assert.equals(time, 50);
        });

        it("runs all existing timers when two timers are matched for being last", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 10);

            this.clock.runToLast();

            assert(spies[0].called);
            assert(spies[1].called);
        });

        it("new timers added with a call time later than the last existing timer are NOT run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 50);
                }),
                sinon.spy(),
            ];

            // Spy calls another setTimeout
            this.clock.setTimeout(spies[0], 10);

            this.clock.runToLast();

            assert.isTrue(spies[0].called);
            assert.isFalse(spies[1].called);
        });

        it("new timers added with a call time earlier than the last existing timer are run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(),
                sinon.spy(() => {
                    test.clock.setTimeout(spies[2], 50);
                }),
                sinon.spy(),
            ];

            this.clock.setTimeout(spies[0], 100);
            // Spy calls another setTimeout
            this.clock.setTimeout(spies[1], 10);

            this.clock.runToLast();

            assert.isTrue(spies[0].called);
            assert.isTrue(spies[1].called);
            assert.isTrue(spies[2].called);
        });

        it("new timers cannot cause an infinite loop", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spy = sinon.spy();
            const recursiveCallback = function () {
                test.clock.setTimeout(recursiveCallback, 0);
            };

            this.clock.setTimeout(recursiveCallback, 0);
            this.clock.setTimeout(spy, 100);

            this.clock.runToLast();

            assert.isTrue(spy.called);
        });

        it("should support clocks with start time", function () {
            this.clock = FakeTimers.createClock(200);
            const that = this;
            let invocations = 0;

            this.clock.setTimeout(function cb() {
                invocations++;
                that.clock.setTimeout(cb, 50);
            }, 50);

            this.clock.runToLast();

            assert.equals(invocations, 1);
        });
    });

    describe("runToLastAsync", function () {
        before(function () {
            if (!promisePresent) {
                this.skip();
            }
        });

        it("settles local promises before later timers", async function () {
            this.clock = FakeTimers.install({ now: 0 });
            const log = [];
            this.clock.setTimeout(() => {
                log.push("T1");
                Promise.resolve().then(() => log.push("P1"));
            }, 10);
            this.clock.setTimeout(() => {
                log.push("T2");
            }, 20);

            await this.clock.runToLastAsync();
            assert.equals(log, ["T1", "P1", "T2"]);
            this.clock.uninstall();
        });

        it("stays side-effect free when no timers", async function () {
            this.clock = FakeTimers.createClock();
            const now = this.clock.now;
            await this.clock.runToLastAsync();
            assert.equals(this.clock.now, now);
        });

        it("returns current time when there are no timers", function () {
            this.clock = FakeTimers.createClock();

            return this.clock.runToLastAsync().then((time) => {
                assert.equals(time, 0);
            });
        });

        it("runs all existing timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return this.clock.runToLastAsync().then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("returns time of the last timer", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 50);

            return this.clock.runToLastAsync().then((time) => {
                assert.equals(time, 50);
            });
        });

        it("runs all existing timers when two timers are matched for being last", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];
            this.clock.setTimeout(spies[0], 10);
            this.clock.setTimeout(spies[1], 10);

            return this.clock.runToLastAsync().then(() => {
                assert(spies[0].called);
                assert(spies[1].called);
            });
        });

        it("new timers added with a call time later than the last existing timer are NOT run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(() => {
                    test.clock.setTimeout(spies[1], 50);
                }),
                sinon.spy(),
            ];

            // Spy calls another setTimeout
            this.clock.setTimeout(spies[0], 10);

            return this.clock.runToLastAsync().then(() => {
                assert.isTrue(spies[0].called);
                assert.isFalse(spies[1].called);
            });
        });

        it(
            "new timers added from a promise with a call time later than the last existing timer" +
                "are NOT run",
            function () {
                this.clock = FakeTimers.createClock();
                const test = this;
                const spies = [
                    sinon.spy(() => {
                        globalThis.Promise.resolve().then(() => {
                            test.clock.setTimeout(spies[1], 50);
                        });
                    }),
                    sinon.spy(),
                ];

                // Spy calls another setTimeout
                this.clock.setTimeout(spies[0], 10);

                return this.clock.runToLastAsync().then(() => {
                    assert.isTrue(spies[0].called);
                    assert.isFalse(spies[1].called);
                });
            },
        );

        it("new timers added with a call time earlier than the last existing timer are run", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spies = [
                sinon.spy(),
                sinon.spy(() => {
                    test.clock.setTimeout(spies[2], 50);
                }),
                sinon.spy(),
            ];

            this.clock.setTimeout(spies[0], 100);
            // Spy calls another setTimeout
            this.clock.setTimeout(spies[1], 10);

            return this.clock.runToLastAsync().then(() => {
                assert.isTrue(spies[0].called);
                assert.isTrue(spies[1].called);
                assert.isTrue(spies[2].called);
            });
        });

        it(
            "new timers added from a promise with a call time earlier than the last existing timer" +
                "are run",
            function () {
                this.clock = FakeTimers.createClock();
                const test = this;
                const spies = [
                    sinon.spy(),
                    sinon.spy(() => {
                        globalThis.Promise.resolve().then(() => {
                            test.clock.setTimeout(spies[2], 50);
                        });
                    }),
                    sinon.spy(),
                ];

                this.clock.setTimeout(spies[0], 100);
                // Spy calls another setTimeout
                this.clock.setTimeout(spies[1], 10);

                return this.clock.runToLastAsync().then(() => {
                    assert.isTrue(spies[0].called);
                    assert.isTrue(spies[1].called);
                    assert.isTrue(spies[2].called);
                });
            },
        );

        it("new timers cannot cause an infinite loop", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spy = sinon.spy();
            const recursiveCallback = function () {
                test.clock.setTimeout(recursiveCallback, 0);
            };

            this.clock.setTimeout(recursiveCallback, 0);
            this.clock.setTimeout(spy, 100);

            return this.clock.runToLastAsync().then(() => {
                assert.isTrue(spy.called);
            });
        });

        it("new timers created from promises cannot cause an infinite loop", function () {
            this.clock = FakeTimers.createClock();
            const test = this;
            const spy = sinon.spy();
            const recursiveCallback = function () {
                globalThis.Promise.resolve().then(() => {
                    test.clock.setTimeout(recursiveCallback, 0);
                });
            };

            this.clock.setTimeout(recursiveCallback, 0);
            this.clock.setTimeout(spy, 100);

            return this.clock.runToLastAsync().then(() => {
                assert.isTrue(spy.called);
            });
        });

        it("should settle user-created promises", function () {
            this.clock = FakeTimers.createClock();
            const spy = sinon.spy();

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(spy);
            }, 55);

            return this.clock.runToLastAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle nested user-created promises", function () {
            this.clock = FakeTimers.createClock();
            const spy = sinon.spy();

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(() => {
                    globalThis.Promise.resolve().then(() => {
                        globalThis.Promise.resolve().then(spy);
                    });
                });
            }, 55);

            return this.clock.runToLastAsync().then(() => {
                assert(spy.calledOnce);
            });
        });

        it("should settle local promises before firing timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];

            globalThis.Promise.resolve().then(spies[0]);

            this.clock.setTimeout(spies[1], 55);

            return this.clock.runToLastAsync().then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should settle user-created promises before firing more timers", function () {
            this.clock = FakeTimers.createClock();
            const spies = [sinon.spy(), sinon.spy()];

            this.clock.setTimeout(() => {
                globalThis.Promise.resolve().then(spies[0]);
            }, 55);

            this.clock.setTimeout(spies[1], 75);

            return this.clock.runToLastAsync().then(() => {
                assert(spies[0].calledBefore(spies[1]));
            });
        });

        it("should run micro-tasks scheduled between timers", async function () {
            const clock = FakeTimers.createClock();
            const fake = sinon.fake();

            clock.setTimeout(() => {
                fake(1);
                clock.queueMicrotask(() => fake(2));
                clock.queueMicrotask(() => fake(3));
            }, 0);
            clock.setTimeout(() => {
                fake(4);
            }, 0);

            await clock.runToLastAsync();
            assert.equals(fake.args[0][0], 1);
            assert.equals(fake.args[1][0], 2);
            assert.equals(fake.args[2][0], 3);
            assert.equals(fake.args[3][0], 4);
        });

        it("should run micro-tasks also when no timers have been scheduled", async function () {
            const clock = FakeTimers.createClock();
            const fake = sinon.fake();

            clock.queueMicrotask(() => fake(1));

            await clock.runToLastAsync();
            assert.equals(fake.args[0][0], 1);
        });
    });

    describe("clearTimeout", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("removes timeout", function () {
            const stub = sinon.stub();
            const id = this.clock.setTimeout(stub, 50);
            this.clock.clearTimeout(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("removes interval", function () {
            const stub = sinon.stub();
            const id = this.clock.setInterval(stub, 50);
            this.clock.clearTimeout(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("does not fire a timeout cleared from a microtask mid-tick", function () {
            const clock = this.clock;
            const stub = sinon.stub();
            const id = clock.setTimeout(stub, 100);

            clock.setTimeout(() => {
                clock.queueMicrotask(() => {
                    clock.clearTimeout(id);
                });
            }, 50);

            clock.tick(100);

            assert.isFalse(stub.called);
        });

        it("removes interval with undefined interval", function () {
            const stub = sinon.stub();
            const id = this.clock.setInterval(stub);
            this.clock.clearTimeout(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("does not remove immediate", function () {
            if (!setImmediatePresent) {
                return this.skip();
            }

            const stub = sinon.stub();
            const id = this.clock.setImmediate(stub);
            assert.exception(
                () => {
                    this.clock.clearTimeout(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setImmediate() but cleared with clearTimeout()",
                },
            );
            this.clock.tick(50);

            assert.isTrue(stub.called);
        });

        it("ignores null argument", function () {
            this.clock.clearTimeout(null);
            assert(true); // doesn't fail
        });

        it("allows a timeout to be scheduled after clearing a native id first", function () {
            this.clock.clearTimeout(1e12);

            refute.exception(() => {
                this.clock.setTimeout(NOOP, 50);
            });

            assert.equals(this.clock.countTimers(), 1);
        });

        it("stores timers in a Map once timer state is initialized", function () {
            this.clock.setTimeout(NOOP, 50);

            assert.equals(this.clock.timers instanceof Map, true);
        });
    });

    describe("reset", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("empties timeouts queue", function () {
            const stub = sinon.stub();
            this.clock.setSystemTime(1000);
            this.clock.setTimeout(stub);
            this.clock.nextTick(stub);
            this.clock.reset();
            this.clock.tick(0);

            assert.isFalse(stub.called);
            assert.equals(this.clock.Date.now(), 0);
        });

        it("resets to the time install with - issue #183", function () {
            const clock = FakeTimers.install({ now: 10000 });
            clock.reset();
            assert.equals(clock.now, 10000);
            clock.uninstall();
        });

        it("resets hrTime - issue #206", function () {
            if (!hrtimePresent) {
                return this.skip();
            }

            const clock = FakeTimers.createClock();
            clock.tick(100);
            assert.equals(clock.hrtime(), [0, 100 * 1e6]);
            clock.reset();
            assert.equals(clock.hrtime(), [0, 0]);
        });

        it("resets hrTime after system time changes", function () {
            if (!hrtimePresent) {
                return this.skip();
            }

            this.clock.tick(0.5);
            this.clock.setSystemTime(1000);
            this.clock.reset();

            assert.equals(this.clock.hrtime(), [0, 0]);
        });
    });

    describe("setInterval", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("throws if no arguments", function () {
            const clock = this.clock;

            assert.exception(() => {
                clock.setInterval();
            });
        });

        it("returns numeric id or object with numeric id", function () {
            const result = this.clock.setInterval(() => {}, 10);

            if (typeof result === "object") {
                assert.isNumber(Number(result));
            } else {
                assert.isNumber(result);
            }
        });

        it("returns unique id", function () {
            const id1 = this.clock.setInterval(() => {}, 10);
            const id2 = this.clock.setInterval(() => {}, 10);

            refute.equals(id2, id1);
        });

        it("schedules recurring timeout", function () {
            const stub = sinon.stub();
            this.clock.setInterval(stub, 10);
            this.clock.tick(99);

            assert.equals(stub.callCount, 9);
        });

        it("keeps recurring when the interval is not finite", function () {
            // Node and browsers clamp a non-finite interval to 1ms and keep
            // repeating; the timer must not fire only once and then die.
            const stub = sinon.stub();
            this.clock.setInterval(stub, NaN);
            this.clock.tick(5);

            assert.equals(stub.callCount, 6);
        });

        it("is not influenced by forward system clock changes", function () {
            const stub = sinon.stub();
            this.clock.setInterval(stub, 10);
            this.clock.tick(11);
            assert.equals(stub.callCount, 1);
            this.clock.setSystemTime(new this.clock.Date().getTime() + 1000);
            this.clock.tick(8);
            assert.equals(stub.callCount, 1);
            this.clock.tick(3);
            assert.equals(stub.callCount, 2);
        });

        it("is not influenced by backward system clock changes", function () {
            const stub = sinon.stub();
            this.clock.setInterval(stub, 10);
            this.clock.tick(5);
            this.clock.setSystemTime(new this.clock.Date().getTime() - 1000);
            this.clock.tick(6);
            assert.equals(stub.callCount, 1);
            this.clock.tick(10);
            assert.equals(stub.callCount, 2);
        });

        it("does not schedule recurring timeout when cleared", function () {
            const clock = this.clock;
            // ESLint fails to detect this correctly
            /* eslint-disable prefer-const */
            let id;
            const stub = sinon.spy(() => {
                if (stub.callCount === 3) {
                    clock.clearInterval(id);
                }
            });

            id = this.clock.setInterval(stub, 10);
            this.clock.tick(100);

            assert.equals(stub.callCount, 3);
        });

        it("passes setTimeout parameters", function () {
            const clock = FakeTimers.createClock();
            const stub = sinon.stub();

            clock.setInterval(stub, 2, "the first", "the second");

            clock.tick(3);

            assert.isTrue(stub.calledWithExactly("the first", "the second"));
        });
    });

    describe("clearInterval", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("removes interval", function () {
            const stub = sinon.stub();
            const id = this.clock.setInterval(stub, 50);
            this.clock.clearInterval(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("does not fire or reschedule an interval cleared from a microtask mid-tick", function () {
            const clock = this.clock;
            const stub = sinon.stub();
            const id = clock.setInterval(stub, 100);

            // The job runs inside the same tick, after the interval has been picked as the next
            // timer to fire but before its callback is invoked.
            clock.setTimeout(() => {
                clock.queueMicrotask(() => {
                    clock.clearInterval(id);
                });
            }, 50);

            clock.tick(100);

            assert.isFalse(stub.called);
            assert.equals(clock.countTimers(), 0);
        });

        it("removes interval with undefined interval", function () {
            const stub = sinon.stub();
            const id = this.clock.setInterval(stub);
            this.clock.clearInterval(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("removes timeout", function () {
            const stub = sinon.stub();
            const id = this.clock.setTimeout(stub, 50);
            this.clock.clearInterval(id);
            this.clock.tick(50);

            assert.isFalse(stub.called);
        });

        it("does not remove immediate", function () {
            if (!setImmediatePresent) {
                return this.skip();
            }

            const stub = sinon.stub();
            const id = this.clock.setImmediate(stub);
            assert.exception(
                () => {
                    this.clock.clearInterval(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setImmediate() but cleared with clearInterval()",
                },
            );
            this.clock.tick(50);

            assert.isTrue(stub.called);
        });

        it("ignores null argument", function () {
            this.clock.clearInterval(null);
            assert(true); // doesn't fail
        });
    });

    describe("Date", function () {
        beforeEach(function () {
            this.now = new GlobalDate().getTime() - 3000;
            this.clock = FakeTimers.createClock(this.now);
            this.Date = globalThis.Date;
        });

        afterEach(function () {
            globalThis.Date = this.Date;
        });

        it("provides date constructor", function () {
            assert.isFunction(this.clock.Date);
        });

        it("creates real Date objects", function () {
            const date = new this.clock.Date();

            assert(Date.prototype.isPrototypeOf(date));
        });

        it("returns date as string when called as function", function () {
            // eslint-disable-next-line new-cap -- calling Date as a function returns a string
            const date = this.clock.Date();

            assert(typeof date === "string");
        });

        it("creates real Date objects when Date constructor is gone", function () {
            const realDate = new Date();
            globalThis.Date = NOOP;

            const date = new this.clock.Date();

            assert(date instanceof realDate.constructor);
        });

        // issue #510
        it("creates Date objects where the constructor prop matches the original", function () {
            const realDate = new Date();
            globalThis.Date = NOOP;

            const date = new this.clock.Date();

            assert.equals(date.constructor.name, realDate.constructor.name);
            assert.equals(date.constructor, realDate.constructor);
        });

        it("creates Date objects where the constructor prop is not enumerable", function () {
            const date = new this.clock.Date();

            assert.equals(Object.keys(date).length, 0);
        });

        it("creates Date objects representing clock time", function () {
            const date = new this.clock.Date();

            assert.equals(date.getTime(), new Date(this.now).getTime());
        });

        it("returns date as string representing clock time", function () {
            // eslint-disable-next-line new-cap -- calling Date as a function returns a string
            const date = this.clock.Date();

            assert.equals(date, new Date(this.now).toString());
        });

        it("listens to ticking clock", function () {
            const date1 = new this.clock.Date();
            this.clock.tick(3);
            const date2 = new this.clock.Date();

            assert.equals(date2.getTime() - date1.getTime(), 3);
        });

        it("listens to system clock changes", function () {
            const date1 = new this.clock.Date();
            this.clock.setSystemTime(date1.getTime() + 1000);
            const date2 = new this.clock.Date();

            assert.equals(date2.getTime() - date1.getTime(), 1000);
        });

        it("creates regular date when passing timestamp", function () {
            const date = new Date();
            const fakeDate = new this.clock.Date(date.getTime());

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing a date as string", function () {
            const date = new Date();
            const fakeDate = new this.clock.Date(date.toISOString());

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing a date as RFC 2822 string", function () {
            const date = new Date("Sat Apr 12 2014 12:22:00 GMT+1000");
            const fakeDate = new this.clock.Date(
                "Sat Apr 12 2014 12:22:00 GMT+1000",
            );

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing year, month", function () {
            const date = new Date(2010, 4);
            const fakeDate = new this.clock.Date(2010, 4);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing y, m, d", function () {
            const date = new Date(2010, 4, 2);
            const fakeDate = new this.clock.Date(2010, 4, 2);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing y, m, d, h", function () {
            const date = new Date(2010, 4, 2, 12);
            const fakeDate = new this.clock.Date(2010, 4, 2, 12);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing y, m, d, h, m", function () {
            const date = new Date(2010, 4, 2, 12, 42);
            const fakeDate = new this.clock.Date(2010, 4, 2, 12, 42);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing y, m, d, h, m, s", function () {
            const date = new Date(2010, 4, 2, 12, 42, 53);
            const fakeDate = new this.clock.Date(2010, 4, 2, 12, 42, 53);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("creates regular date when passing y, m, d, h, m, s, ms", function () {
            const date = new Date(2010, 4, 2, 12, 42, 53, 498);
            const fakeDate = new this.clock.Date(2010, 4, 2, 12, 42, 53, 498);

            assert.equals(fakeDate.getTime(), date.getTime());
        });

        it("returns date as string when calling with arguments", function () {
            // eslint-disable-next-line new-cap -- calling Date as a function returns a string
            const fakeDateStr = this.clock.Date(2010, 4, 2, 12, 42, 53, 498);

            assert.equals(fakeDateStr, new this.clock.Date().toString());
        });

        it("returns date as string when calling with timestamp", function () {
            // eslint-disable-next-line new-cap -- calling Date as a function returns a string
            const fakeDateStr = this.clock.Date(1);

            assert.equals(fakeDateStr, new this.clock.Date().toString());
        });

        it("creates objects that are instances of Date", function () {
            assert(new this.clock.Date() instanceof Date);
        });

        it("supports now method if present", function () {
            assert.same(typeof this.clock.Date.now, typeof Date.now);
        });

        describe("now", function () {
            it("returns clock.now", function () {
                if (!Date.now) {
                    return this.skip();
                }

                /* eslint camelcase: "off" */
                const clock_now = this.clock.Date.now();
                const global_now = GlobalDate.now();

                assert(this.now <= clock_now && clock_now <= global_now);
            });

            it("is undefined", function () {
                if (Date.now) {
                    return this.skip();
                }

                assert.isUndefined(this.clock.Date.now);
            });
        });

        it("mirrors parse method", function () {
            assert.same(this.clock.Date.parse, Date.parse);
        });

        it("mirrors UTC method", function () {
            assert.same(this.clock.Date.UTC, Date.UTC);
        });

        it("mirrors toUTCString method", function () {
            assert.same(
                this.clock.Date.prototype.toUTCString,
                Date.prototype.toUTCString,
            );
        });

        describe("toSource", function () {
            before(function () {
                if (!Date.toSource) {
                    this.skip();
                }
            });

            it("is mirrored", function () {
                assert.same(this.clock.Date.toSource(), Date.toSource());
            });

            it("is undefined", function () {
                assert.isUndefined(this.clock.Date.toSource);
            });
        });

        it("mirrors toString output", function () {
            assert.same(this.clock.Date.toString(), Date.toString());
        });

        it("recognises instances of the original Date as instances of itself", function () {
            let originalDateInstance = new Date();
            assert(originalDateInstance instanceof this.clock.Date);
        });
    });

    describe("stubTimers", function () {
        beforeEach(function () {
            this.dateNow = globalThis.Date.now;
        });

        afterEach(function () {
            if (this.clock) {
                this.clock.uninstall();
            }

            clearTimeout(this.timer);
            if (this.dateNow === undefined) {
                delete globalThis.Date.now;
            } else {
                globalThis.Date.now = this.dateNow;
            }
        });

        it("returns clock object", function () {
            this.clock = FakeTimers.install();

            assert.isObject(this.clock);
            assert.isFunction(this.clock.tick);
        });

        it("has clock property", function () {
            this.clock = FakeTimers.install();

            assert.same(setTimeout.clock, this.clock);
            assert.same(clearTimeout.clock, this.clock);
            assert.same(setInterval.clock, this.clock);
            assert.same(clearInterval.clock, this.clock);
            assert.same(Date.clock, this.clock);
        });

        it("takes an object parameter", function () {
            this.clock = FakeTimers.install({});
        });

        it("throws a TypeError when toFake and toNotFake are both specified", function () {
            assert.exception(
                () => {
                    FakeTimers.install({
                        toFake: ["setTimeout"],
                        toNotFake: ["setInterval"],
                    });
                },
                {
                    name: "TypeError",
                    message:
                        "config.toFake and config.toNotFake cannot be used together",
                },
            );
        });

        it("throws a TypeError on a number parameter", function () {
            assert.exception(function () {
                this.clock = FakeTimers.install(0);
            });
        });

        it("sets initial timestamp", function () {
            this.clock = FakeTimers.install({ now: 1400 });

            assert.equals(this.clock.now, 1400);
        });

        it("replaces global setTimeout", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            setTimeout(stub, 1000);
            this.clock.tick(1000);

            assert(stub.called);
        });

        it("global fake setTimeout should return id", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            const to = setTimeout(stub, 1000);

            if (typeof setTimeout(NOOP, 0) === "object") {
                assert.isNumber(Number(to));
                assert.isFunction(to.ref);
                assert.isFunction(to.unref);
            } else {
                assert.isNumber(to);
            }
        });

        it("global fake setTimeout().ref() should return timer", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            if (typeof setTimeout(NOOP, 0) === "object") {
                const to = setTimeout(stub, 1000).ref();
                assert.isNumber(Number(to));
                assert.isFunction(to.ref);
                assert.isFunction(to.unref);
            }
        });

        it("global fake setTimeout().unref() should return timer", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            if (typeof setTimeout(NOOP, 0) === "object") {
                const to = setTimeout(stub, 1000).unref();
                assert.isNumber(Number(to));
                assert.isFunction(to.ref);
                assert.isFunction(to.unref);
            }
        });

        it("global fake setTimeout().refresh() should return same timer", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            if (typeof setTimeout(NOOP, 0) === "object") {
                const timeout = setTimeout(stub, 1000);
                const to = timeout.refresh();
                assert(timeout === to);
            }
            this.clock.uninstall();
        });

        it("replaces global clearTimeout", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            clearTimeout(setTimeout(stub, 1000));
            this.clock.tick(1000);

            assert.isFalse(stub.called);
        });

        it("uninstalls global setTimeout", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();
            this.clock.uninstall();

            this.timer = setTimeout(stub, 1000);
            this.clock.tick(1000);

            assert.isFalse(stub.called);
            assert.same(setTimeout, FakeTimers.timers.setTimeout);
        });

        it("uninstalls global clearTimeout", function () {
            this.clock = FakeTimers.install();
            sinon.stub();
            this.clock.uninstall();

            assert.same(clearTimeout, FakeTimers.timers.clearTimeout);
        });

        it("replaces global setInterval", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            setInterval(stub, 500);
            this.clock.tick(1000);

            assert(stub.calledTwice);
        });

        it("replaces global clearInterval", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();

            clearInterval(setInterval(stub, 500));
            this.clock.tick(1000);

            assert.isFalse(stub.called);
        });

        it("uninstalls global setInterval", function () {
            this.clock = FakeTimers.install();
            const stub = sinon.stub();
            this.clock.uninstall();

            this.timer = setInterval(stub, 1000);
            this.clock.tick(1000);

            assert.isFalse(stub.called);
            assert.same(setInterval, FakeTimers.timers.setInterval);
        });

        it("uninstalls global clearInterval", function () {
            this.clock = FakeTimers.install();
            sinon.stub();
            this.clock.uninstall();

            assert.same(clearInterval, FakeTimers.timers.clearInterval);
        });

        it("uninstalls global cancelIdleCallback", function () {
            if (globalThis.cancelIdleCallback === undefined) {
                return this.skip();
            }
            this.clock = FakeTimers.install();
            sinon.stub();
            this.clock.uninstall();

            assert.same(
                cancelIdleCallback,
                FakeTimers.timers.cancelIdleCallback,
            );
        });

        if (hrtimePresent) {
            it("replaces global process.hrtime", function () {
                this.clock = FakeTimers.install();
                const prev = process.hrtime();
                this.clock.tick(1000);
                const result = process.hrtime(prev);
                assert.same(result[0], 1);
                assert.same(result[1], 0);
            });

            it("uninstalls global process.hrtime", function () {
                this.clock = FakeTimers.install();
                this.clock.uninstall();
                assert.same(process.hrtime, FakeTimers.timers.hrtime);
                const prev = process.hrtime();
                this.clock.tick(1000);
                const result = process.hrtime(prev);
                assert.same(result[0], 0);
            });
        }

        if (performanceNowPresent) {
            it("replaces global performance.now", function () {
                this.clock = FakeTimers.install();
                const prev = performance.now();
                this.clock.tick(1000);
                const next = performance.now();
                assert.same(next, 1000);
                assert.same(prev, 0);
            });

            it("uninstalls global performance.now", function () {
                const oldNow = performance.now;
                this.clock = FakeTimers.install();
                assert.same(performance.now, this.clock.performance.now);
                this.clock.uninstall();
                assert.same(performance.now, oldNow);
            });

            /* For instance, Safari 9 has performance.now(), but no performance.mark() */
            if (performanceMarkPresent) {
                it("should let performance.mark still be callable after FakeTimers.install() (#136)", function () {
                    this.clock = FakeTimers.install();
                    refute.exception(() => {
                        globalThis.performance.mark("a name");
                    });
                });
            }

            it("should not alter the global performance properties and methods", function () {
                // In Phantom.js environment, Performance.prototype has only "now" method.
                // For testing, some stub functions need to be assigned.
                if (typeof Performance === "undefined") {
                    return this.skip();
                }

                Performance.prototype.someFunc1 = function () {};
                Performance.prototype.someFunc2 = function () {};
                Performance.prototype.someFunc3 = function () {};

                this.clock = FakeTimers.install();

                assert.isFunction(performance.someFunc1);
                assert.isFunction(performance.someFunc2);
                assert.isFunction(performance.someFunc3);

                this.clock.uninstall();

                delete Performance.prototype.someFunc1;
                delete Performance.prototype.someFunc2;
                delete Performance.prototype.someFunc3;
            });

            it("should mock performance on Node 16+", function () {
                // node 16+ has a performance object but not a global constructor
                if (typeof performance === "undefined") {
                    return this.skip();
                }
                if (typeof Performance !== "undefined") {
                    return this.skip();
                }

                // does not crash
                this.clock = FakeTimers.install();
                this.clock.uninstall();
            });

            it("should create fake versions of `mark` and `measure` that return PerformanceEntry objects", function () {
                if (typeof Performance === "undefined") {
                    return this.skip();
                }

                function testEntry(performanceEntry) {
                    assert.keys(performanceEntry, [
                        "startTime",
                        "duration",
                        "name",
                        "entryType",
                    ]);

                    assert(typeof performanceEntry.toJSON() === "string");
                }

                this.clock = FakeTimers.install();
                testEntry(performance.mark("foo"));
                testEntry(performance.measure("bar", "s", "t"));
            });

            it("should create fake version of `timeOrigin` that returns the installed time", function () {
                if (typeof Performance === "undefined") {
                    return this.skip();
                }

                this.clock = FakeTimers.install({ now: new Date(1234) });
                assert.isNumber(performance.timeOrigin);
                assert.equals(performance.timeOrigin, 1234);
            });

            it("should replace the getEntries, getEntriesByX methods with noops that return []", function () {
                if (typeof Performance === "undefined") {
                    return this.skip();
                }

                const backupDescriptors =
                    Object.getOwnPropertyDescriptors(Performance);

                function noop() {
                    return ["foo"];
                }

                for (const propName of [
                    "getEntries",
                    "getEntriesByName",
                    "getEntriesByType",
                ]) {
                    Object.defineProperty(Performance.prototype, propName, {
                        writable: true,
                    });
                }

                Performance.prototype.getEntries = noop;
                Performance.prototype.getEntriesByName = noop;
                Performance.prototype.getEntriesByType = noop;

                this.clock = FakeTimers.install();

                assert.equals(performance.getEntries(), []);
                assert.equals(performance.getEntriesByName(), []);
                assert.equals(performance.getEntriesByType(), []);

                this.clock.uninstall();

                assert.equals(performance.getEntries(), ["foo"]);
                assert.equals(performance.getEntriesByName(), ["foo"]);
                assert.equals(performance.getEntriesByType(), ["foo"]);

                Object.keys(backupDescriptors).forEach((key) => {
                    Object.defineProperty(
                        Performance.prototype,
                        key,
                        backupDescriptors[key],
                    );
                });
            });
        }

        /* eslint-disable mocha/no-setup-in-describe */
        it("deletes global property on uninstall if it was inherited onto the global object", function () {
            // Give the global object an inherited 'setTimeout' method
            const proto = { Date, setTimeout: NOOP };
            const myGlobal = Object.create(proto);

            this.clock = FakeTimers.withGlobal(myGlobal).install({
                now: 0,
                toFake: ["setTimeout"],
            });
            assert.isTrue(myGlobal.hasOwnProperty("setTimeout"));
            this.clock.uninstall();

            assert.isFalse(myGlobal.hasOwnProperty("setTimeout"));
        });

        it("uninstalls global property on uninstall if it is present on the global object itself", function () {
            // Directly give the global object a setTimeout method
            const myGlobal = { Date, setTimeout: NOOP };

            this.clock = FakeTimers.withGlobal(myGlobal).install({
                now: 0,
                toFake: ["setTimeout"],
            });
            assert.isTrue(myGlobal.hasOwnProperty("setTimeout"));
            this.clock.uninstall();

            assert.isTrue(myGlobal.hasOwnProperty("setTimeout"));
        });

        it("fakes Date constructor", function () {
            this.clock = FakeTimers.install({ now: 0 });
            const now = new Date();

            refute.same(Date, FakeTimers.timers.Date);
            assert.equals(now.getTime(), 0);
        });

        it("fake Date constructor should mirror Date's properties", function () {
            this.clock = FakeTimers.install({ now: 0 });

            assert(Boolean(Date.parse));
            assert(Boolean(Date.UTC));
        });

        it("decide on Date.now support at call-time when supported", function () {
            globalThis.Date.now = NOOP;
            this.clock = FakeTimers.install({ now: 0 });

            assert.equals(typeof Date.now, "function");
        });

        it("decide on Date.now support at call-time when unsupported", function () {
            globalThis.Date.now = undefined;
            this.clock = FakeTimers.install({ now: 0 });

            assert.isUndefined(Date.now);
        });

        it("mirrors custom Date properties", function () {
            const f = function () {
                return "";
            };
            globalThis.Date.format = f;
            this.clock = FakeTimers.install();

            assert.equals(Date.format, f);
        });

        it("uninstalls Date constructor", function () {
            this.clock = FakeTimers.install({ now: 0 });
            this.clock.uninstall();

            assert.same(GlobalDate, FakeTimers.timers.Date);
        });

        it("fakes provided methods", function () {
            this.clock = FakeTimers.install({
                now: 0,
                toFake: ["setTimeout", "Date"],
            });

            refute.same(setTimeout, FakeTimers.timers.setTimeout);
            refute.same(Date, FakeTimers.timers.Date);
        });

        it("resets faked methods", function () {
            this.clock = FakeTimers.install({
                now: 0,
                toFake: ["setTimeout", "Date"],
            });
            this.clock.uninstall();

            assert.same(setTimeout, FakeTimers.timers.setTimeout);
            assert.same(Date, FakeTimers.timers.Date);
        });

        it("does not fake methods not provided", function () {
            this.clock = FakeTimers.install({
                now: 0,
                toFake: ["setTimeout", "Date"],
            });

            assert.same(clearTimeout, FakeTimers.timers.clearTimeout);
            assert.same(setInterval, FakeTimers.timers.setInterval);
            assert.same(clearInterval, FakeTimers.timers.clearInterval);
        });
    });

    describe("shouldAdvanceTime", function () {
        it("should create an auto advancing timer", function (done) {
            const testDelay = 29;
            const date = new Date("2015-09-25");
            const clock = FakeTimers.install({
                now: date,
                shouldAdvanceTime: true,
            });
            assert.same(Date.now(), 1443139200000);
            const timeoutStarted = Date.now();

            setTimeout(() => {
                const timeDifference = Date.now() - timeoutStarted;
                assert.same(timeDifference, testDelay);
                clock.uninstall();
                done();
            }, testDelay);
        });

        it("can change the delta on the auto advancing timer", async function () {
            const testDelay = 10;
            const date = new Date("2015-09-25");
            const clock = FakeTimers.install({
                now: date,
                shouldAdvanceTime: true,
                advanceTimeDelta: 20,
            });
            clock.setTickMode({ mode: "interval", delta: 10 });
            assert.same(Date.now(), 1443139200000);
            const timeoutStarted = Date.now();

            await new Promise((resolve) => {
                setTimeout(() => {
                    const timeDifference = Date.now() - timeoutStarted;
                    assert.same(timeDifference, testDelay);
                    clock.uninstall();
                    resolve();
                }, testDelay);
            });
        });

        it("can cancel the auto advancing timer by setting mode to manual", async function () {
            const testDelay = 10;
            const date = new Date("2015-09-25");
            const originalSetTimeout = setTimeout;
            const clock = FakeTimers.install({
                now: date,
                shouldAdvanceTime: true,
            });
            clock.setTickMode({ mode: "manual" });
            const timeoutStarted = Date.now();

            await new Promise((resolve) => {
                originalSetTimeout(() => {
                    assert.same(timeoutStarted, Date.now());
                    clock.uninstall();
                    resolve();
                }, testDelay);
            });
        });

        it("should test setImmediate", function (done) {
            if (!setImmediatePresent) {
                return this.skip();
            }

            const date = new Date("2015-09-25");
            const clock = FakeTimers.install({
                now: date,
                shouldAdvanceTime: true,
            });
            assert.same(Date.now(), 1443139200000);
            const timeoutStarted = Date.now();

            setImmediate(() => {
                const timeDifference = Date.now() - timeoutStarted;
                assert.same(timeDifference, 0);
                clock.uninstall();
                done();
            });
        });

        it("should test setInterval", function (done) {
            const interval = 20;
            let intervalsTriggered = 0;
            const cyclesToTrigger = 3;
            const date = new Date("2015-09-25");
            const clock = FakeTimers.install({
                now: date,
                shouldAdvanceTime: true,
            });
            assert.same(Date.now(), 1443139200000);
            const timeoutStarted = Date.now();

            const intervalId = setInterval(() => {
                if (++intervalsTriggered === cyclesToTrigger) {
                    clearInterval(intervalId);
                    const timeDifference = Date.now() - timeoutStarted;
                    assert.same(timeDifference, interval * cyclesToTrigger);
                    clock.uninstall();
                    done();
                }
            }, interval);
        });

        it("should not depend on having to stub setInterval or clearInterval to work", function (done) {
            const origSetInterval = globalThis.setInterval;
            const origClearInterval = globalThis.clearInterval;

            const clock = FakeTimers.install({
                shouldAdvanceTime: true,
                toFake: ["setTimeout"],
            });

            assert.equals(globalThis.setInterval, origSetInterval);
            assert.equals(globalThis.clearInterval, origClearInterval);

            setTimeout(() => {
                clock.uninstall();
                done();
            }, 0);
        });
    });

    describe("setTickMode", function () {
        const originalSetTimeout = setTimeout;
        let clock;
        const date = new Date("2015-09-25");

        beforeEach(function () {
            clock = FakeTimers.install({ now: date });
        });

        afterEach(function () {
            clock.reset();
            clock.uninstall();
        });

        it("should support setting the tick mode to interval", function (done) {
            const testDelay = 29;
            clock.setTickMode({ mode: "interval", delta: 10 });
            assert.same(Date.now(), 1443139200000);
            const timeoutStarted = Date.now();

            setTimeout(() => {
                const timeDifference = Date.now() - timeoutStarted;
                assert.same(timeDifference, testDelay);
                clock.uninstall();
                done();
            }, testDelay);
        });

        it("should support setting the tick mode to manual from interval", async function () {
            clock.setTickMode({ mode: "interval", delta: 1 });
            // ensure interval tick is on by resolving a patched timer
            await new Promise((resolve) => {
                setTimeout(resolve, 5);
            });

            clock.setTickMode({ mode: "manual" });
            let resolved = false;
            setTimeout(() => {
                resolved = true;
            });
            // wait unpatched time and verify the patched timer was not resolved automatically
            await new Promise((resolve) => {
                originalSetTimeout(resolve, 5);
            });
            assert.isFalse(resolved);
        });

        describe("nextAsync", function () {
            beforeEach(function () {
                clock.setTickMode({ mode: "nextAsync" });
            });

            it("does not create an infinite loop when uninstalled while a tickAsync is in flight", function (done) {
                // Regression test for https://github.com/sinonjs/fake-timers/issues/564.
                // tickAsync() pauses nextAsync mode, then its .finally() restores it.
                // If uninstall() runs before .finally() fires, the restore must be a no-op.
                setTimeout(done, 100);
                clock.tickAsync(100); // intentionally NOT awaited
                // afterEach will call clock.uninstall() while tickAsync is still in flight
            });

            it("can always wait for a timer to execute", async function () {
                await new Promise((resolve) => {
                    setTimeout(resolve, 100);
                });
            });

            it("can mix promises inside timers", async function () {
                await new Promise((resolve) => {
                    setTimeout(async () => {
                        await Promise.resolve();
                        setTimeout(() => {
                            resolve();
                        }, 100);
                    }, 100);
                });
            });

            it("automatically advances all timers", async function () {
                const p1 = new Promise((resolve) => {
                    setTimeout(resolve, 50);
                });
                const p2 = new Promise((resolve) => {
                    setTimeout(resolve, 50);
                });
                const p3 = new Promise((resolve) => {
                    setTimeout(resolve, 100);
                });
                await Promise.all([p1, p2, p3]);
            });

            it("can turn off and on auto advancing of time", async function () {
                let p2Resolved = false;
                const p1 = new Promise((resolve) => {
                    setTimeout(resolve, 1);
                });
                const p2 = new Promise((resolve) => {
                    setTimeout(() => {
                        p2Resolved = true;
                        resolve();
                    }, 2);
                });
                const p3 = new Promise((resolve) => {
                    setTimeout(resolve, 3);
                });

                await p1;

                clock.setTickMode({ mode: "manual" });
                // wait real, unpatched time to ensure p2 doesn't resolve on its own
                await new Promise((resolve) => {
                    originalSetTimeout(resolve, 5);
                });
                assert.isFalse(p2Resolved);

                // simply updating the tick mode should not result in time immediately advancing
                clock.setTickMode({ mode: "nextAsync" });
                assert.isFalse(p2Resolved);

                // wait real, unpatched time and observe p2 and p3 resolve on their own
                await new Promise((resolve) => {
                    originalSetTimeout(resolve, 5);
                });
                await p2;
                await p3;
                assert.equals(p2Resolved, true);
            });

            describe("works with manual calls to async tick functions", function () {
                let timerLog;
                let allTimersDone;

                beforeEach(function () {
                    // Pause AUMC before adding timers so setup is deterministic.
                    // Each test re-enables nextAsync synchronously before its first await.
                    clock.setTickMode({ mode: "manual" });
                    timerLog = [];
                    allTimersDone = new Promise((resolve) => {
                        setTimeout(() => timerLog.push(1), 1);
                        setTimeout(() => timerLog.push(2), 2);
                        setTimeout(() => timerLog.push(3), 3);
                        setTimeout(() => {
                            timerLog.push(4);
                            setTimeout(() => {
                                timerLog.push(5);
                                resolve();
                            }, 1);
                        }, 5);
                    });
                });

                afterEach(async function () {
                    await allTimersDone;
                    assert.equals(timerLog, [1, 2, 3, 4, 5]);
                });

                it("runAllAsync", async function () {
                    clock.setTickMode({ mode: "nextAsync" });
                    await clock.runAllAsync();
                    assert.equals(timerLog, [1, 2, 3, 4, 5]);
                });

                it("nextAsync", async function () {
                    clock.setTickMode({ mode: "nextAsync" });
                    await clock.nextAsync();
                    assert.equals(timerLog, [1]);
                    await clock.nextAsync();
                    assert.equals(timerLog, [1, 2]);
                    await clock.nextAsync();
                    assert.equals(timerLog, [1, 2, 3]);
                });

                it("tickAsync", async function () {
                    clock.setTickMode({ mode: "nextAsync" });
                    await clock.tickAsync(2);
                    assert.equals(timerLog, [1, 2]);
                    await clock.tickAsync(1);
                    assert.equals(timerLog, [1, 2, 3]);
                });
            });
        });
    });

    describe("shouldClearNativeTimers", function () {
        function createCallback(done, succeed) {
            return function () {
                if (succeed) {
                    done();
                } else {
                    done(new Error("Timer was not cleared."));
                }
            };
        }

        afterEach(function () {
            if (this.clock?.uninstall) {
                this.clock.uninstall();
            }
            sinon.restore();
        });

        it("outputs a warning once if not enabled", function (done) {
            // This test does not work well in watch mode, as Chokidar sets up timers
            // that trips up this test
            if (isRunningInWatchMode || !hasV8StyleStackFormat) {
                this.skip();
            }

            const timer = globalThis.setTimeout(createCallback(done, true));
            const stub = sinon.stub(globalThis.console, "warn");
            this.clock = FakeTimers.install();

            globalThis.clearTimeout(timer);
            globalThis.clearTimeout(timer);
            assert.equals(stub.callCount, 1);

            // asserting on stack trace formats is engine dependent
            const lines = stub.getCall(0).args[0].split("\n");
            assert(
                lines[2].includes("at "),
                "expected stack trace to be included in warning",
            );
        });

        it("can clear setTimeout", function (done) {
            const timer = globalThis.setTimeout(createCallback(done, false));
            globalThis.setTimeout(createCallback(done, true));

            this.clock = FakeTimers.install({ shouldClearNativeTimers: true });
            globalThis.clearTimeout(timer);
        });

        it("can clear setInterval", function (done) {
            const timer = globalThis.setInterval(createCallback(done, false));
            if (timer && typeof timer === "object") {
                timer.unref(); // prevents hung failed test for node
            }

            globalThis.setTimeout(createCallback(done, true));
            this.clock = FakeTimers.install({ shouldClearNativeTimers: true });
            globalThis.clearInterval(timer);
        });

        it("can clear setImmediate", function (done) {
            if (globalThis.setImmediate === undefined) {
                return this.skip();
            }

            const timer = globalThis.setImmediate(createCallback(done, false));
            globalThis.setImmediate(createCallback(done, true));
            this.clock = FakeTimers.install({ shouldClearNativeTimers: true });
            globalThis.clearImmediate(timer);
        });

        it("can clear requestAnimationFrame", function (done) {
            if (globalThis.requestAnimationFrame === undefined) {
                return this.skip();
            }

            const timer = globalThis.requestAnimationFrame(
                createCallback(done, false),
            );
            globalThis.requestAnimationFrame(createCallback(done, true));
            this.clock = FakeTimers.install({ shouldClearNativeTimers: true });
            globalThis.cancelAnimationFrame(timer);
        });

        it("can clear requestIdleCallback", function (done) {
            if (globalThis.requestIdleCallback === undefined) {
                return this.skip();
            }

            // it's safe to use `requestIdleCallback` here
            // eslint-disable-next-line compat/compat
            const timer = globalThis.requestIdleCallback(
                createCallback(done, false),
            );
            // eslint-disable-next-line compat/compat
            globalThis.requestIdleCallback(createCallback(done, true));
            this.clock = FakeTimers.install({ shouldClearNativeTimers: true });
            globalThis.cancelIdleCallback(timer);
        });
    });

    describe("requestAnimationFrame", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("throws if no arguments", function () {
            const clock = this.clock;

            assert.exception(() => {
                clock.requestAnimationFrame();
            });
        });

        it("returns numeric id or object with numeric id", function () {
            const result = this.clock.requestAnimationFrame(NOOP);

            assert.isNumber(result);
        });

        it("returns unique id", function () {
            const id1 = this.clock.requestAnimationFrame(NOOP);
            const id2 = this.clock.requestAnimationFrame(NOOP);

            refute.equals(id2, id1);
        });

        it("should run every 16ms", function () {
            const stub = sinon.stub();
            this.clock.requestAnimationFrame(stub);
            this.clock.tick(15);

            assert.equals(0, stub.callCount);

            this.clock.tick(1);

            assert.equals(1, stub.callCount);
        });

        it("should be called with performance.now() when available", function () {
            const clock = FakeTimers.withGlobal({
                Date,
                setTimeout: sinon.fake(),
                clearTimeout: sinon.fake(),
                performance: {
                    now: sinon.fake(),
                },
            }).createClock(123456789);
            const stub = sinon.stub();
            clock.requestAnimationFrame(stub);
            clock.tick(20);

            assert(stub.calledWith(16));
        });

        it("should be called with performance.now() even when performance unavailable", function () {
            const clock = FakeTimers.withGlobal({
                Date,
                setTimeout: sinon.fake(),
                clearTimeout: sinon.fake(),
            }).createClock(123456789);
            const stub = sinon.stub();
            clock.requestAnimationFrame(stub);
            clock.tick(20);

            assert(stub.calledWith(16));
        });

        it("should call callback once", function () {
            const stub = sinon.stub();
            this.clock.requestAnimationFrame(stub);
            this.clock.tick(32);

            assert.equals(stub.callCount, 1);
        });

        it("should schedule two callbacks before the next frame at the same time", function () {
            const stub1 = sinon.stub();
            const stub2 = sinon.stub();

            this.clock.requestAnimationFrame(stub1);

            this.clock.tick(5);

            this.clock.requestAnimationFrame(stub2);

            this.clock.tick(11);

            assert(stub1.calledWith(16));
            assert(stub2.calledWith(16));
        });

        it("should properly schedule callback for 3rd frame", function () {
            const stub1 = sinon.stub();
            const stub2 = sinon.stub();

            this.clock.requestAnimationFrame(stub1);

            this.clock.tick(57);

            this.clock.requestAnimationFrame(stub2);

            this.clock.tick(10);

            assert(stub1.calledWith(16));
            assert(stub2.calledWith(64));
        });

        it("should schedule for next frame if on current frame", function () {
            const stub = sinon.stub();
            this.clock.tick(16);
            this.clock.requestAnimationFrame(stub);
            this.clock.tick(16);

            assert(stub.calledWith(32));
        });
    });

    describe("cancelAnimationFrame", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("removes animation frame", function () {
            const stub = sinon.stub();
            const id = this.clock.requestAnimationFrame(stub);
            this.clock.cancelAnimationFrame(id);
            this.clock.tick(16);

            assert.isFalse(stub.called);
        });

        it("does not remove timeout", function () {
            const stub = sinon.stub();
            const id = this.clock.setTimeout(stub, 50);
            assert.exception(
                () => {
                    this.clock.cancelAnimationFrame(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setTimeout() but cleared with cancelAnimationFrame()",
                },
            );
            this.clock.tick(50);

            assert.isTrue(stub.called);
        });

        it("does not remove interval", function () {
            const stub = sinon.stub();
            const id = this.clock.setInterval(stub, 50);
            assert.exception(
                () => {
                    this.clock.cancelAnimationFrame(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setInterval() but cleared with cancelAnimationFrame()",
                },
            );
            this.clock.tick(50);

            assert.isTrue(stub.called);
        });

        it("does not remove immediate", function () {
            if (!setImmediatePresent) {
                return this.skip();
            }

            const stub = sinon.stub();
            const id = this.clock.setImmediate(stub);
            assert.exception(
                () => {
                    this.clock.cancelAnimationFrame(id);
                },
                {
                    message:
                        "Cannot clear timer: timer created with setImmediate() but cleared with cancelAnimationFrame()",
                },
            );
            this.clock.tick(50);

            assert.isTrue(stub.called);
        });

        it("ignores null argument", function () {
            this.clock.cancelAnimationFrame(null);
            assert(true); // doesn't fail
        });
    });

    describe("runToFrame", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("should tick next frame", function () {
            this.clock.runToFrame();

            assert.equals(this.clock.now, 16);

            this.clock.tick(3);
            this.clock.runToFrame();

            assert.equals(this.clock.now, 32);
        });
    });

    describe("jump", function () {
        beforeEach(function () {
            this.clock = FakeTimers.install({ now: 0 });
        });

        afterEach(function () {
            this.clock.uninstall();
        });

        it("ignores timers which wouldn't be run", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 1000);

            this.clock.jump(500);

            assert(stub.notCalled);
        });

        it("pushes back execution time for skipped timers", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(() => {
                stub(this.clock.Date.now());
            }, 1000);

            this.clock.jump(2000);

            assert(stub.calledOnce);
            assert(stub.calledWith(2000));
        });

        it("handles multiple pending timers and types", function () {
            const longTimers = [sinon.stub(), sinon.stub()];
            const shortTimers = [sinon.stub(), sinon.stub(), sinon.stub()];
            this.clock.setTimeout(longTimers[0], 2000);
            this.clock.setInterval(longTimers[1], 2500);
            this.clock.setTimeout(shortTimers[0], 250);
            this.clock.setInterval(shortTimers[1], 100);
            this.clock.requestAnimationFrame(shortTimers[2]);

            this.clock.jump(1500);

            for (const stub of longTimers) {
                assert(stub.notCalled);
            }
            for (const stub of shortTimers) {
                assert(stub.calledOnce);
            }
        });

        it("supports string time arguments", function () {
            const stub = sinon.stub();
            this.clock.setTimeout(stub, 100000); // 100000 = 1:40

            this.clock.jump("01:50");

            assert(stub.calledOnce);
        });

        it("throws on NaN", function () {
            const clock = this.clock;

            assert.exception(
                () => {
                    clock.jump(NaN);
                },
                { message: "NaN ticks are not supported" },
            );
        });
    });

    describe("setSystemTime", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock(1000);
        });

        it("throws on NaN", function () {
            const clock = this.clock;

            assert.exception(
                () => {
                    clock.setSystemTime(NaN);
                },
                { message: "now should not be NaN" },
            );
            assert.equals(clock.now, 1000);
        });

        it("throws on an invalid Date", function () {
            const clock = this.clock;

            assert.exception(
                () => {
                    clock.setSystemTime(new Date(NaN));
                },
                { message: "now should be a valid Date" },
            );
            assert.equals(clock.now, 1000);
        });
    });

    describe("createClock", function () {
        it("throws on NaN", function () {
            assert.exception(
                () => {
                    FakeTimers.createClock(NaN);
                },
                { message: "now should not be NaN" },
            );
        });

        it("throws on an invalid Date", function () {
            assert.exception(
                () => {
                    FakeTimers.createClock(new Date(NaN));
                },
                { message: "now should be a valid Date" },
            );
        });
    });

    describe("performance.now()", function () {
        before(function () {
            if (!performanceNowPresent) {
                this.skip();
            }
        });

        it("should start at 0", function () {
            const clock = FakeTimers.createClock(1001);
            const result = clock.performance.now();
            assert.same(result, 0);
        });

        it("should run along with clock.tick", function () {
            const clock = FakeTimers.createClock(0);
            clock.tick(5001);
            const result = clock.performance.now();
            assert.same(result, 5001);
        });

        it("should listen to multiple ticks in performance.now", function () {
            const clock = FakeTimers.createClock(0);
            for (let i = 0; i < 10; i++) {
                const next = clock.performance.now();
                assert.same(next, 1000 * i);
                clock.tick(1000);
            }
        });

        it("should run with ticks with timers set", function () {
            const clock = FakeTimers.createClock(0);
            clock.setTimeout(() => {
                const result = clock.performance.now();
                assert.same(result, 2500);
            }, 2500);
            clock.tick(5000);
        });
    });

    describe("Node perf_hooks performance.now()", function () {
        const performance = perfHooksModule?.performance;

        before(function () {
            if (!performance) {
                this.skip();
            }
        });

        beforeEach(function () {
            this.originalDescriptor = Object.getOwnPropertyDescriptor(
                performance,
                "now",
            );
        });
        afterEach(function () {
            if (this.clock) {
                this.clock.uninstall();
            }
            if (this.originalDescriptor) {
                Object.defineProperty(
                    performance,
                    "now",
                    this.originalDescriptor,
                );
            } else {
                delete performance.now;
            }
        });

        it("advances with the fake clock for CommonJS and ESM consumers", async function () {
            const esm = await import("node:perf_hooks");
            this.clock = FakeTimers.install({ toFake: ["performance"] });

            assert.same(performance.now(), 0);
            assert.same(esm.performance.now(), 0);
            this.clock.tick(12.5);
            assert.same(performance.now(), 12.5);
            assert.same(esm.performance.now(), 12.5);
        });

        it("restores the original method and own property descriptor", function () {
            const original = performance.now;
            const descriptor = Object.getOwnPropertyDescriptor(
                performance,
                "now",
            );
            this.clock = FakeTimers.install({ toFake: ["performance"] });
            assert.same(performance.now, this.clock.performance.now);

            this.clock.uninstall();
            this.clock.uninstall();
            assert.same(performance.now, original);
            assert.equals(
                [Object.getOwnPropertyDescriptor(performance, "now")],
                [descriptor],
            );
        });

        it("restores an existing own property descriptor", function () {
            const descriptor = {
                configurable: true,
                enumerable: true,
                writable: false,
                value: () => 42,
            };
            Object.defineProperty(performance, "now", descriptor);
            this.clock = FakeTimers.install({ toFake: ["performance"] });
            this.clock.tick(8);
            assert.same(performance.now(), 8);
            this.clock.uninstall();
            assert.equals(
                Object.getOwnPropertyDescriptor(performance, "now"),
                descriptor,
            );
        });

        it("leaves performance.now unchanged when performance is excluded", function () {
            const original = performance.now;
            this.clock = FakeTimers.install({ toNotFake: ["performance"] });
            assert.same(performance.now, original);
        });

        it("does not affect perf_hooks when installing on a custom global", function () {
            const original = performance.now;
            this.clock = FakeTimers.withGlobal({ Date, performance }).install({
                toFake: ["performance"],
            });
            assert.same(performance.now, original);
            this.clock.uninstall();
            assert.same(performance.now, original);
        });
    });

    describe("process.hrtime()", function () {
        before(function () {
            if (!hrtimePresent) {
                this.skip();
            }
        });

        afterEach(function () {
            if (this.clock) {
                this.clock.uninstall();
            }
        });

        it("should start at 0", function () {
            const clock = FakeTimers.createClock(1001);
            const result = clock.hrtime();
            assert.same(result[0], 0);
            assert.same(result[1], 0);
        });

        it("should run along with clock.tick", function () {
            const clock = FakeTimers.createClock(0);
            clock.tick(5001);
            const prev = clock.hrtime();
            clock.tick(5001);
            const result = clock.hrtime(prev);
            assert.same(result[0], 5);
            assert.same(result[1], 1000000);
        });

        it("should run along with clock.tick when timers set", function () {
            const clock = FakeTimers.createClock(0);
            const prev = clock.hrtime();
            clock.setTimeout(() => {
                const result = clock.hrtime(prev);
                assert.same(result[0], 2);
                assert.same(result[1], 500000000);
            }, 2500);
            clock.tick(5000);
        });

        it("should not move with setSystemTime", function () {
            const clock = FakeTimers.createClock(0);
            const prev = clock.hrtime();
            clock.setSystemTime(9000);
            clock.setSystemTime(50000);
            const result = clock.hrtime(prev);
            assert.same(result[0], 0);
            assert.same(result[1], 0);
        });

        it("should move with timeouts", function () {
            const clock = FakeTimers.createClock();
            const result = clock.hrtime();
            assert.same(result[0], 0);
            assert.same(result[1], 0);
            clock.setTimeout(() => {}, 1000);
            clock.runAll();
            const result2 = clock.hrtime();
            assert.same(result2[0], 1);
            assert.same(result2[1], 0);
        });

        it("should handle floating point", function () {
            const clock = FakeTimers.createClock();
            clock.tick(1022.7791);
            const result = clock.hrtime([0, 20000000]);

            assert.equals(result, [1, 2779100]);
        });
    });

    describe("process.hrtime.bigint()", function () {
        before(function () {
            if (!hrtimeBigintPresent) {
                this.skip();
            }
        });

        afterEach(function () {
            if (this.clock) {
                this.clock.uninstall();
            }
        });

        it("should start at 0n", function () {
            const clock = FakeTimers.createClock(1001);
            const result = clock.hrtime.bigint();
            assert.same(result, BigInt(0));
        });

        it("should run along with clock.tick", function () {
            const clock = FakeTimers.createClock(0);
            clock.tick(5001);
            const result = clock.hrtime.bigint();
            assert.same(result, BigInt(5.001e9));
        });

        it("should run along with clock.tick when timers set", function () {
            const clock = FakeTimers.createClock(0);
            clock.setTimeout(() => {
                const result = clock.hrtime.bigint();
                assert.same(result, BigInt(2.5e9));
            }, 2500);
            clock.tick(5000);
        });

        it("should not move with setSystemTime", function () {
            const clock = FakeTimers.createClock(0);
            clock.setSystemTime(50000);
            const result = clock.hrtime.bigint();
            assert.same(result, BigInt(0));
        });

        it("should move with timeouts", function () {
            const clock = FakeTimers.createClock();
            const result = clock.hrtime.bigint();
            assert.same(result, BigInt(0));
            clock.setTimeout(() => {}, 1000);
            clock.runAll();
            const result2 = clock.hrtime.bigint();
            assert.same(result2, BigInt(1e9));
        });
    });

    describe("queueMicrotask semantics", function () {
        // adapted from Node's tests
        let clock, called;

        before(function () {
            if (!queueMicrotaskPresent) {
                this.skip();
            }
        });

        beforeEach(function () {
            clock = FakeTimers.createClock();
            called = false;
        });

        it("runs without timers", function () {
            clock.queueMicrotask(() => {
                called = true;
            });
            clock.runAll();
            assert(called);
        });

        it("runs when runMicrotasks is called on the clock", function () {
            clock.queueMicrotask(() => {
                called = true;
            });
            clock.runMicrotasks();
            assert(called);
        });

        it("runs with timers and before them", function () {
            let last = "";
            clock.queueMicrotask(() => {
                called = true;
                last = "tick";
            });
            clock.setTimeout(() => {
                last = "timeout";
            });
            clock.runAll();
            assert(called);
            assert.equals(last, "timeout");
        });

        it("does not fire timeout cleared by microtask before its turn", function () {
            let calls = 0;
            let second;
            clock.setTimeout(() => {
                clock.queueMicrotask(() => {
                    clock.clearTimeout(second);
                });
            }, 1000);
            second = clock.setTimeout(() => {
                calls += 1;
            }, 1000);
            clock.tick(1500);
            assert.equals(calls, 0);
            assert.equals(clock.countTimers(), 0);
        });

        it("does not fire interval cleared by microtask and allows subsequent tick", function () {
            let calls = 0;
            const id = clock.setInterval(() => {
                calls += 1;
                clock.queueMicrotask(() => {
                    clock.clearInterval(id);
                });
            }, 1000);
            clock.tick(2500);
            assert.equals(calls, 1);
            assert.equals(clock.countTimers(), 0);
            clock.tick(1000);
            assert.equals(calls, 1);
        });
    });

    describe("nextTick semantics", function () {
        before(function () {
            if (!nextTickPresent) {
                this.skip();
            }
        });

        it("runs without timers", function () {
            const clock = FakeTimers.createClock();
            let called = false;
            clock.nextTick(() => {
                called = true;
            });
            clock.runAll();
            assert(called);
        });

        it("runs when runMicrotasks is called on the clock", function () {
            const clock = FakeTimers.createClock();
            let called = false;
            clock.nextTick(() => {
                called = true;
            });
            clock.runMicrotasks();
            assert(called);
        });

        it("respects loopLimit from below in runMicrotasks", function () {
            const clock = FakeTimers.createClock(0, 100);
            let i;

            for (i = 0; i < 99; i++) {
                // eslint-disable-next-line no-loop-func
                clock.nextTick(() => {
                    i--;
                });
            }
            clock.runMicrotasks();
            assert.equals(i, 0);
        });

        it("respects loopLimit from above in runMicrotasks", function () {
            const clock = FakeTimers.createClock(0, 100);
            for (let i = 0; i < 120; i++) {
                clock.nextTick(() => {});
            }
            assert.exception(() => {
                clock.runMicrotasks();
            });
        });

        it("detects infinite nextTick cycles", function () {
            const clock = FakeTimers.createClock(0, 1000);
            clock.nextTick(function repeat() {
                clock.nextTick(repeat);
            });
            assert.exception(() => {
                clock.runMicrotasks();
            });
        });

        it("runs with timers - and before them", function () {
            const clock = FakeTimers.createClock();
            let last = "";
            let called = false;
            clock.nextTick(() => {
                called = true;
                last = "tick";
            });
            clock.setTimeout(() => {
                last = "timeout";
            });
            clock.runAll();
            assert(called);
            assert.equals(last, "timeout");
        });

        it("runs when time is progressed", function () {
            const clock = FakeTimers.createClock();
            let called = false;
            clock.nextTick(() => {
                called = true;
            });
            assert(!called);
            clock.tick(0);
            assert(called);
        });

        it("runs between timers", function () {
            const clock = FakeTimers.createClock();
            const order = [];
            clock.setTimeout(() => {
                order.push("timer-1");
                clock.nextTick(() => {
                    order.push("tick");
                });
            });

            clock.setTimeout(() => {
                order.push("timer-2");
            });
            clock.runAll();
            assert.same(order[0], "timer-1");
            assert.same(order[1], "tick");
            assert.same(order[2], "timer-2");
        });

        it("installs with microticks", function () {
            const clock = FakeTimers.install({ toFake: ["nextTick"] });
            let called = false;
            process.nextTick(() => {
                called = true;
            });
            clock.runAll();
            assert(called);
            clock.uninstall();
        });

        it("installs with microticks and timers in order", function () {
            const clock = FakeTimers.install({
                toFake: ["nextTick", "setTimeout"],
            });
            const order = [];
            setTimeout(() => {
                order.push("timer-1");
                process.nextTick(() => {
                    order.push("tick");
                });
            });
            setTimeout(() => {
                order.push("timer-2");
            });
            clock.runAll();
            assert.same(order[0], "timer-1");
            assert.same(order[1], "tick");
            assert.same(order[2], "timer-2");
            clock.uninstall();
        });

        it("uninstalls", function () {
            const clock = FakeTimers.install({ toFake: ["nextTick"] });
            clock.uninstall();
            let called = false;
            process.nextTick(() => {
                called = true;
            });
            clock.runAll();
            assert(!called);
        });

        it("returns an empty list of timers on immediate uninstall", function () {
            const clock = FakeTimers.install();
            const timers = clock.uninstall();
            assert.equals(timers, []);
        });

        it("returns a timer if uninstalling before it's called", function () {
            const clock = FakeTimers.install();
            clock.setTimeout(() => {}, 100);
            const timers = clock.uninstall();
            assert.equals(timers.length, 1);
            assert.equals(timers[0].createdAt, clock.now);
            assert.equals(timers[0].callAt, clock.now + 100);
            assert(typeof timers[0].id !== "undefined");
        });

        it("does not return already executed timers on uninstall", function () {
            const clock = FakeTimers.install();
            clock.setTimeout(() => {}, 100);
            clock.setTimeout(() => {}, 200);
            clock.tick(100);
            const timers = clock.uninstall();
            assert.equals(timers.length, 1);
            assert.equals(timers[0].createdAt, clock.now - 100);
            assert.equals(timers[0].callAt, clock.now + 100);
            assert(typeof timers[0].id !== "undefined");
        });

        it("returns multiple timers on uninstall if created", function () {
            const clock = FakeTimers.install();
            let i;

            for (i = 0; i < 5; i++) {
                // yes, it's silly to create a function in a loop. This is a test, we can live with it
                clock.setTimeout(() => {}, 100 * i);
            }
            const timers = clock.uninstall();
            assert.equals(timers.length, 5);
            for (i = 0; i < 5; i++) {
                assert.equals(timers[i].createdAt, clock.now);
                assert.equals(timers[i].callAt, clock.now + 100 * i);
            }
            assert(typeof timers[0].id !== "undefined");
        });

        it("nextTick passes arguments", function () {
            const clock = FakeTimers.install();
            let called = false;
            process.nextTick((value) => {
                called = value;
            }, true);
            clock.runAll();
            assert(called);
            clock.uninstall();
        });
    });

    describe("requestIdleCallback", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("throws if no arguments", function () {
            const clock = this.clock;

            assert.exception(() => {
                clock.requestIdleCallback();
            });
        });

        it("returns numeric id", function () {
            const result = this.clock.requestIdleCallback(NOOP);

            assert.isNumber(result);
        });

        it("returns unique id", function () {
            const id1 = this.clock.requestIdleCallback(NOOP);
            const id2 = this.clock.requestIdleCallback(NOOP);
            this.clock.runAll();

            refute.equals(id2, id1);
        });

        it("runs after all timers", function () {
            const spy = sinon.spy();
            this.clock.requestIdleCallback(spy);
            this.clock.runAll();

            assert(spy.called);
        });

        it("runs immediately with timeout option if there isn't any timer already queued", function () {
            const spy = sinon.spy();
            this.clock.requestIdleCallback(spy, { timeout: 20 });
            this.clock.tick(1);

            assert(spy.called);
        });

        it("runs no later than timeout option even if there are any timers", function () {
            const spy = sinon.spy();
            this.clock.setTimeout(NOOP, 10);
            this.clock.setTimeout(NOOP, 30);
            this.clock.requestIdleCallback(spy, { timeout: 20 });
            this.clock.tick(20);

            assert(spy.called);
        });

        it("runs only if existing timers have been processed when no timeout option is provided", function () {
            const spy = sinon.spy();
            this.clock.setTimeout(NOOP, 30);
            this.clock.requestIdleCallback(spy);
            this.clock.tick(35);

            assert.isTrue(spy.called);
        });

        it("runs when queued behind several later timers", function () {
            const clock = this.clock;
            const calls = [];
            clock.setTimeout(() => {
                clock.requestIdleCallback(() => {
                    calls.push("idle");
                });
            }, 10);
            clock.setTimeout(() => {
                calls.push("timeout 100");
            }, 100);
            clock.setTimeout(() => {
                calls.push("timeout 150");
            }, 150);
            clock.setTimeout(NOOP, 5000);
            clock.tick(1000);

            assert.equals(calls, ["idle", "timeout 100", "timeout 150"]);
        });

        it("does not stop runToLast before the last timer", function () {
            this.clock.setTimeout(NOOP, 50);
            this.clock.requestIdleCallback(NOOP);
            this.clock.setTimeout(NOOP, 250);
            this.clock.runToLast();

            assert.equals(this.clock.now, 250);
        });

        it("does not make runToLast tick backwards", function () {
            const clock = this.clock;
            clock.setTimeout(() => {
                clock.requestIdleCallback(NOOP);
            }, 10);
            clock.setTimeout(NOOP, 100);
            clock.setTimeout(NOOP, 150);
            clock.setTimeout(NOOP, 5000);
            clock.tick(1000);
            clock.runToLast();

            assert.equals(clock.now, 5000);
        });
    });

    describe("cancelIdleCallback", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("removes idle callback", function () {
            const stub = sinon.stub();
            const callbackId = this.clock.requestIdleCallback(stub, {
                timeout: 0,
            });
            this.clock.cancelIdleCallback(callbackId);
            this.clock.runAll();

            assert.isFalse(stub.called);
        });

        it("removes idle callback with a timeout", function () {
            const stub = sinon.stub();
            const callbackId = this.clock.requestIdleCallback(stub, {
                timeout: 1000,
            });
            this.clock.cancelIdleCallback(callbackId);
            this.clock.runAll();

            assert.isFalse(stub.called);
        });
    });

    describe("Node timers module", function () {
        before(function () {
            if (!timersModule || !timersModule.setTimeout) {
                this.skip();
            }
        });

        /**
         * Returns elements that are present in both lists.
         * @function
         * @template E
         * @param {E[]} [list1] first list to compare
         * @param {E[]} [list2] second list to compare
         * @returns {E[]} values that appear in both lists
         */
        function getIntersection(list1, list2) {
            return list1.filter((value) => list2.includes(value));
        }

        /**
         * Get property names and original values from timers module.
         * @function
         * @param {string[]} [toFake] timer or API names to inspect
         * @returns {{propertyName: string, originalValue: unknown}[]} the original values for each requested property
         */
        function getOriginals(toFake) {
            return toFake.map((propertyName) => ({
                propertyName,
                originalValue: timersModule[propertyName],
            }));
        }

        afterEach(function () {
            if (this.clock) {
                this.clock.uninstall();
                delete this.clock;
            }
        });

        it("should install all timers", function () {
            const toFake = getIntersection(
                Object.getOwnPropertyNames(timersModule),
                Object.getOwnPropertyNames(FakeTimers.timers),
            );
            const originals = getOriginals(toFake);

            this.clock = FakeTimers.install();

            for (const { propertyName, originalValue } of originals) {
                refute.same(timersModule[propertyName], originalValue);
            }
        });

        it("should uninstall all timers", function () {
            const toFake = getIntersection(
                Object.getOwnPropertyNames(timersModule),
                Object.getOwnPropertyNames(FakeTimers.timers),
            );
            const originals = getOriginals(toFake);

            this.clock = FakeTimers.install();
            this.clock.uninstall();

            for (const { propertyName, originalValue } of originals) {
                assert.same(timersModule[propertyName], originalValue);
            }
        });

        it("should have synchronized clock with globalObject", function () {
            this.clock = FakeTimers.install();

            const globalStub = sinon.stub();
            const timersStub = sinon.stub();

            timersModule.setTimeout(timersStub, 5);
            setTimeout(globalStub, 5);
            this.clock.tick(5);
            assert(globalStub.calledOnce);
            assert(timersStub.calledOnce);
        });

        it("fakes and resets provided methods", function () {
            const toFake = ["setTimeout", "Date"];
            const originals = getOriginals(toFake);
            this.clock = FakeTimers.install({ toFake });

            for (const { propertyName, originalValue } of originals) {
                if (originalValue === undefined) {
                    assert.same(timersModule[propertyName], originalValue);
                } else {
                    refute.same(timersModule[propertyName], originalValue);
                }
            }
        });

        it("resets faked methods", function () {
            const toFake = ["setTimeout", "Date"];
            const originals = getOriginals(toFake);

            this.clock = FakeTimers.install({ toFake });
            this.clock.uninstall();

            for (const { propertyName, originalValue } of originals) {
                assert.same(timersModule[propertyName], originalValue);
            }
        });

        it("does not fake methods not provided", function () {
            const toFake = ["setTimeout", "Date"];
            const notToFake = ["clearTimeout", "setInterval", "clearInterval"];
            const originals = getOriginals(notToFake);

            this.clock = FakeTimers.install({ toFake });

            for (const { propertyName, originalValue } of originals) {
                assert.same(timersModule[propertyName], originalValue);
            }
        });

        it("does not fake methods excluded with toNotFake", function () {
            const excludedMethods = ["setTimeout", "setInterval"];
            const fakedMethods = ["setImmediate"];
            const excludedOriginals = getOriginals(excludedMethods);
            const fakedOriginals = getOriginals(fakedMethods);

            this.clock = FakeTimers.install({ toNotFake: excludedMethods });

            for (const { propertyName, originalValue } of excludedOriginals) {
                assert.same(timersModule[propertyName], originalValue);
            }

            for (const { propertyName, originalValue } of fakedOriginals) {
                refute.same(timersModule[propertyName], originalValue);
            }
        });

        it("does not fake when installing on custom global object", function () {
            const original = timersModule.setTimeout;
            this.clock = FakeTimers.withGlobal({
                Date,
                setTimeout: sinon.fake(),
                clearTimeout: sinon.fake(),
            }).install({
                ignoreMissingTimers: true,
            });
            assert.same(timersModule.setTimeout, original);
        });

        it("does not rely on a custom global hasOwnProperty implementation", function () {
            const clock = FakeTimers.withGlobal({
                Date,
                setTimeout: sinon.fake(),
                clearTimeout: sinon.fake(),
                hasOwnProperty() {
                    throw new Error("should not be called");
                },
            }).install({
                ignoreMissingTimers: true,
            });

            clock.uninstall();
        });
    });

    describe("Node timers/promises module", function () {
        let clock;

        before(function () {
            if (!timersPromisesModule || !timersPromisesModule.setTimeout) {
                this.skip();
            }
        });

        afterEach(function () {
            if (clock) {
                clock.uninstall();
                clock = undefined;
            }
        });

        it("should install all methods", function () {
            const methodNames = ["setTimeout", "setImmediate", "setInterval"];
            const originals = Object.fromEntries(
                methodNames.map((it) => [it, timersPromisesModule[it]]),
            );

            clock = FakeTimers.install();

            for (const methodName of methodNames) {
                refute.equals(
                    timersPromisesModule[methodName],
                    originals[methodName],
                );
            }
        });

        it("should uninstall all methods", function () {
            const methodNames = ["setTimeout", "setImmediate", "setInterval"];
            const originals = Object.fromEntries(
                methodNames.map((it) => [it, timersPromisesModule[it]]),
            );

            clock = FakeTimers.install();
            clock.uninstall();

            for (const methodName of methodNames) {
                assert.equals(
                    timersPromisesModule[methodName],
                    originals[methodName],
                );
            }
        });

        it("should only install & uninstall provided methods", function () {
            const methodNames = ["setTimeout", "setImmediate"];
            const originals = Object.fromEntries(
                methodNames.map((it) => [it, timersPromisesModule[it]]),
            );

            clock = FakeTimers.install({
                toFake: methodNames,
            });

            for (const methodName of methodNames) {
                refute.equals(
                    timersPromisesModule[methodName],
                    originals[methodName],
                );
            }

            clock.uninstall();

            for (const methodName of methodNames) {
                assert.equals(
                    timersPromisesModule[methodName],
                    originals[methodName],
                );
            }
        });

        it("should not install methods not provided", function () {
            const original = timersPromisesModule.setInterval;
            clock = FakeTimers.install({
                toFake: ["setTimeout", "setImmediate"],
            });

            assert.equals(timersPromisesModule.setInterval, original);
        });

        it("should not install when using custom global object", function () {
            const methodNames = ["setTimeout", "setImmediate", "setInterval"];
            const originals = Object.fromEntries(
                methodNames.map((it) => [it, timersPromisesModule[it]]),
            );

            clock = FakeTimers.withGlobal({
                Date,
                setTimeout: sinon.fake(),
                clearTimeout: sinon.fake(),
            }).install({
                ignoreMissingTimers: true,
            });

            for (const methodName of methodNames) {
                assert.equals(
                    timersPromisesModule[methodName],
                    originals[methodName],
                );
            }
        });

        describe("The setTimeout function", function () {
            it("should resolve after specified time", async function () {
                clock = FakeTimers.install();
                const promise = timersPromisesModule.setTimeout(100);

                let resolved = false;
                promise.then(() => {
                    resolved = true;
                });

                await clock.tickAsync(100);

                assert.equals(resolved, true);
            });

            it("should not resolve before specified time", async function () {
                clock = FakeTimers.install();
                const promise = timersPromisesModule.setTimeout(100);

                let resolved = false;
                promise.then(() => {
                    resolved = true;
                });

                await clock.tickAsync(50);

                assert.equals(resolved, false);
            });

            it("should resolve with specified value", async function () {
                clock = FakeTimers.install();
                const promise = timersPromisesModule.setTimeout(
                    100,
                    "example value",
                );

                clock.tick(100);
                const result = await promise;
                assert.equals(result, "example value");
            });

            it("should reject early when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const promise = timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                abortController.abort();

                await assert.rejects(promise);
            });

            it("should remove abort listener when resolving", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                clock.tick(100);
                await promise;

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                abortController.abort();
                await promise.catch(() => {});

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when uninstalling", function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                clock.uninstall();
                clock = undefined;

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove listener from abort listener map when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const promise = timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                abortController.abort();
                await promise.catch(() => {});

                assert.equals(clock.abortListenerMap.size, 0);
            });

            it("should remove listener from abort listener map when resolving", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const promise = timersPromisesModule.setTimeout(100, null, {
                    signal: abortController.signal,
                });

                clock.tick(100);
                await promise;

                assert.equals(clock.abortListenerMap.size, 0);
            });
        });

        describe("The setImmediate function", function () {
            it("should resolve immediately after tick", async function () {
                clock = FakeTimers.install();
                const promise = timersPromisesModule.setImmediate();

                let resolved = false;
                promise.then(() => {
                    resolved = true;
                });

                await clock.tickAsync(0);

                assert.equals(resolved, true);
            });

            it("should resolve with specified value", async function () {
                clock = FakeTimers.install();
                const promise =
                    timersPromisesModule.setImmediate("example value");

                clock.tick(0);
                const result = await promise;
                assert.equals(result, "example value");
            });

            it("should reject early when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const promise = timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                abortController.abort();

                await assert.rejects(promise);
            });

            it("should remove abort listener when resolving", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                clock.tick(0);
                await promise;

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                abortController.abort();
                await promise.catch(() => {});

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when uninstalling", function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                clock.uninstall();
                clock = undefined;

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove listener from abort listener map when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                abortController.abort();
                await promise.catch(() => {});

                assert.equals(clock.abortListenerMap.size, 0);
            });

            it("should remove listener from abort listener map when resolving", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const promise = timersPromisesModule.setImmediate(null, {
                    signal: abortController.signal,
                });

                clock.tick(0);
                await promise;

                assert.equals(clock.abortListenerMap.size, 0);
            });
        });

        describe("The setInterval function", function () {
            it("should resolve after specified time", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                let resolved = false;
                iter.next().then(() => {
                    resolved = true;
                });

                await clock.tickAsync(100);

                assert.equals(resolved, true);
            });

            it("should not resolve before specified time", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                let resolved = false;
                iter.next().then(() => {
                    resolved = true;
                });

                await clock.tickAsync(50);

                assert.equals(resolved, false);
            });

            it("should resolve at specified interval", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                let first = false;
                iter.next().then(() => {
                    first = true;
                });
                await clock.tickAsync(100);

                assert.equals(first, true);

                let second = false;
                iter.next().then(() => {
                    second = true;
                });
                await clock.tickAsync(100);

                assert.equals(second, true);

                let third = false;
                iter.next().then(() => {
                    third = true;
                });
                await clock.tickAsync(100);

                assert.equals(third, true);
            });

            it("should resolve as not done", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                clock.tick(100);
                const result = await iter.next();

                assert.equals(result.done, false);
            });

            it("should resolve with specified value", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(
                    100,
                    "example value",
                );
                const iter = iterable[Symbol.asyncIterator]();

                clock.tick(100);
                const result = await iter.next();

                assert.equals(result.value, "example value");
            });

            it("should immediately resolve when behind", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                clock.tick(300);

                await assert.resolves(iter.next());
                await assert.resolves(iter.next());
                await assert.resolves(iter.next());
            });

            it("should handle concurrent next calls as if sequential", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                let first = false;
                let second = false;
                let third = false;
                iter.next().then(() => {
                    first = true;
                });
                iter.next().then(() => {
                    second = true;
                });
                iter.next().then(() => {
                    third = true;
                });

                await clock.tickAsync(100);

                assert.equals(first, true);
                assert.equals(second, false);
                assert.equals(third, false);

                await clock.tickAsync(100);

                assert.equals(second, true);
                assert.equals(third, false);

                await clock.tickAsync(100);

                assert.equals(third, true);
            });

            it("should resolve as done after return has been called", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                const returnResult = await iter.return();
                const nextResult = await iter.next();

                assert.equals(returnResult.done, true);
                assert.equals(nextResult.done, true);
            });

            it("should wait to resolve return until all outstanding next calls have resolved", async function () {
                clock = FakeTimers.install();
                const iterable = timersPromisesModule.setInterval(100);
                const iter = iterable[Symbol.asyncIterator]();

                let first, second, third;
                iter.next().then((it) => {
                    first = it;
                });
                iter.next().then((it) => {
                    second = it;
                });
                iter.next().then((it) => {
                    third = it;
                });

                let returned;
                iter.return().then((it) => {
                    returned = it;
                });

                await clock.tickAsync(100);
                assert.equals(first.done, false);
                assert.isUndefined(returned);

                await clock.tickAsync(100);
                assert.equals(second.done, false);
                assert.isUndefined(returned);

                await clock.tickAsync(100);
                assert.equals(third.done, false);
                assert.equals(returned.done, true);
            });

            it("should reject early when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                const iter = iterable[Symbol.asyncIterator]();

                const promise = iter.next();
                abortController.abort();

                await assert.rejects(promise);
            });

            it("should not leave timers when the signal is already aborted", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const reason = new Error("aborted");
                abortController.abort(reason);
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                const iter = iterable[Symbol.asyncIterator]();

                assert.equals(clock.countTimers(), 0);
                await assert.rejects(iter.next(), reason);

                assert.equals(await iter.next(), {
                    done: true,
                    value: undefined,
                });
                assert.equals(await iter.return(), {
                    done: true,
                    value: undefined,
                });
                assert.equals(clock.countTimers(), 0);
                assert.equals(clock.runAll(), 0);
                assert.equals(await clock.runAllAsync(), 0);
            });

            it("should resolve as done after initial reject when aborting", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                const iter = iterable[Symbol.asyncIterator]();

                const first = iter.next();
                const second = iter.next();
                const third = iter.next();

                abortController.abort();

                await assert.rejects(first);

                const secondResult = await second;
                const thirdResult = await third;
                assert.equals(secondResult.done, true);
                assert.equals(thirdResult.done, true);
            });

            it("should remove abort listener when returning", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                const iter = iterable[Symbol.asyncIterator]();

                await iter.return();

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when aborting", function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                iterable[Symbol.asyncIterator]();

                abortController.abort();

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove abort listener when uninstalling", function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                iterable[Symbol.asyncIterator]();

                clock.uninstall();
                clock = undefined;

                assert.equals(
                    abortController.signal.removeEventListener.called,
                    true,
                );
            });

            it("should remove listener from abort listener map when aborting", function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                iterable[Symbol.asyncIterator]();

                abortController.abort();

                assert.equals(clock.abortListenerMap.size, 0);
            });

            it("should remove listener from abort listener map when returning", async function () {
                clock = FakeTimers.install();
                const abortController = new AbortController();
                abortController.signal.removeEventListener = sinon.stub();
                const iterable = timersPromisesModule.setInterval(100, null, {
                    signal: abortController.signal,
                });
                const iter = iterable[Symbol.asyncIterator]();

                await iter.return();

                assert.equals(clock.abortListenerMap.size, 0);
            });
        });
    });
});

describe("loop limit stack trace", function () {
    let test;
    const expectedMessage =
        "Aborting after running 5 timers, assuming an infinite loop!";

    beforeEach(function () {
        test = this;
        this.clock = FakeTimers.install({ loopLimit: 5 });
    });

    afterEach(function () {
        this.clock.uninstall();
    });

    describe("queueMicrotask", function () {
        beforeEach(function () {
            function recursiveQueueMicroTask() {
                test.clock.queueMicrotask(recursiveQueueMicroTask);
            }

            recursiveQueueMicroTask();
        });

        it("provides a stack trace for running microtasks", function () {
            let caughtError = false;

            try {
                test.clock.runMicrotasks();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.match(
                    err.stack,
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Microtask - recursiveQueueMicroTask`,
                    ),
                );
            }
            assert.equals(caughtError, true);
        });
    });

    describe("nextTick", function () {
        beforeEach(function () {
            function recursiveQueueMicroTask() {
                test.clock.nextTick(recursiveQueueMicroTask);
            }

            recursiveQueueMicroTask();
        });

        it("provides a stack trace for running microtasks", function () {
            let caughtError = false;

            try {
                test.clock.runMicrotasks();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.match(
                    err.stack,
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Microtask - recursiveQueueMicroTask`,
                    ),
                );
            }
            assert.equals(caughtError, true);
        });
    });

    describe("setTimeout", function () {
        beforeEach(function () {
            function recursiveCreateTimer() {
                setTimeout(function recursiveCreateTimerTimeout() {
                    recursiveCreateTimer();
                }, 10);
            }

            recursiveCreateTimer();
        });

        it("provides a stack trace for running all async", function () {
            const catchSpy = sinon.spy();

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    const err = catchSpy.firstCall.args[0];
                    assert.equals(err.message, expectedMessage);
                    assert.match(
                        err.stack,
                        new RegExp(
                            `Error: ${expectedMessage}\\s+Timeout - recursiveCreateTimerTimeout`,
                        ),
                    );
                });
        });

        it("provides a stack trace for running all sync", function () {
            let caughtError = false;

            try {
                test.clock.runAll();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.match(
                    err.stack,
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Timeout - recursiveCreateTimerTimeout`,
                    ),
                );
            }
            assert.equals(caughtError, true);
        });
    });

    describe("requestIdleCallback", function () {
        beforeEach(function () {
            function recursiveCreateTimer() {
                test.clock.requestIdleCallback(
                    function recursiveCreateTimerTimeout() {
                        recursiveCreateTimer();
                    },
                    { timeout: 10 },
                );
            }

            recursiveCreateTimer();
        });

        it("provides a stack trace for running all async", function () {
            const catchSpy = sinon.spy();

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    const err = catchSpy.firstCall.args[0];
                    assert.equals(err.message, expectedMessage);
                    assert.match(
                        err.stack,
                        new RegExp(
                            `Error: ${expectedMessage}\\s+Timeout - recursiveCreateTimerTimeout`,
                        ),
                    );
                });
        });

        it("provides a stack trace for running all sync", function () {
            let caughtError = false;

            try {
                test.clock.runAll();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.match(
                    err.stack,
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Timeout - recursiveCreateTimerTimeout`,
                    ),
                );
            }
            assert.equals(caughtError, true);
        });
    });

    describe("setInterval", function () {
        beforeEach(function () {
            let id;
            function recursiveCreateTimer() {
                if (id) {
                    clearInterval(id);
                }
                id = setInterval(function recursiveCreateTimerTimeout() {
                    recursiveCreateTimer();
                }, 10);
            }

            recursiveCreateTimer();
        });

        it("provides a stack trace for running all async", function () {
            const catchSpy = sinon.spy();

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    const err = catchSpy.firstCall.args[0];
                    assert.equals(err.message, expectedMessage);
                    assert.match(
                        err.stack,
                        new RegExp(
                            `Error: ${expectedMessage}\\s+Interval - recursiveCreateTimerTimeout`,
                        ),
                    );
                    assert.match(err.stack, /recursiveCreateTimer/);
                });
        });

        it("provides a stack trace for running all sync", function () {
            let caughtError = false;

            try {
                test.clock.runAll();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.match(
                    err.stack,
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Interval - recursiveCreateTimerTimeout`,
                    ),
                );
                assert.match(err.stack, /recursiveCreateTimer/);
            }
            assert.equals(caughtError, true);
        });
    });

    describe("setImmediate", function () {
        before(function () {
            if (!setImmediatePresent) {
                this.skip();
            }
        });

        beforeEach(function () {
            function recursiveCreateTimer() {
                setImmediate(function recursiveCreateTimerTimeout() {
                    recursiveCreateTimer();
                });
            }

            recursiveCreateTimer();
        });

        it("provides a stack trace for running all async", function () {
            const catchSpy = sinon.spy();

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    const err = catchSpy.firstCall.args[0];
                    assert.equals(err.message, expectedMessage);
                    assert.equals(
                        new RegExp(
                            `Error: ${expectedMessage}\\s+Immediate - recursiveCreateTimerTimeout\\s+(at )*recursiveCreateTimer`,
                        ).test(err.stack),
                        true,
                    );
                });
        });

        it("provides a stack trace for running all sync", function () {
            let caughtError = false;

            try {
                test.clock.runAll();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.equals(
                    new RegExp(
                        `Error: ${expectedMessage}\\s+Immediate - recursiveCreateTimerTimeout\\s+(at )*recursiveCreateTimer`,
                    ).test(err.stack),
                    true,
                );
            }
            assert.equals(caughtError, true);
        });
    });

    describe("requestAnimationFrame", function () {
        beforeEach(function () {
            function recursiveCreateTimer() {
                test.clock.requestAnimationFrame(
                    function recursiveCreateTimerTimeout() {
                        recursiveCreateTimer();
                    },
                );
            }

            recursiveCreateTimer();
        });

        it("provides a stack trace for running all async", function () {
            const catchSpy = sinon.spy();

            return test.clock
                .runAllAsync()
                .catch(catchSpy)
                .then(() => {
                    assert(catchSpy.calledOnce);
                    const err = catchSpy.firstCall.args[0];
                    assert.equals(err.message, expectedMessage);
                    assert.equals(
                        new RegExp(
                            `Error: ${expectedMessage}\\s+AnimationFrame - recursiveCreateTimerTimeout\\s+(at )*recursiveCreateTimer`,
                        ).test(err.stack),
                        true,
                    );
                });
        });

        it("provides a stack trace for running all sync", function () {
            let caughtError = false;

            try {
                test.clock.runAll();
            } catch (err) {
                caughtError = true;
                assert.equals(err.message, expectedMessage);
                assert.equals(
                    new RegExp(
                        `Error: ${expectedMessage}\\s+AnimationFrame - recursiveCreateTimerTimeout\\s+(at )*recursiveCreateTimer`,
                    ).test(err.stack),
                    true,
                );
            }
            assert.equals(caughtError, true);
        });
    });
});

describe("requestAnimationFrame scheduling", function () {
    it("keeps frame scheduling monotonic when system time changes", function () {
        const clock = FakeTimers.createClock(0);
        clock.setSystemTime(1000);
        let frameTimestamp;

        clock.requestAnimationFrame((timestamp) => {
            frameTimestamp = timestamp;
        });

        clock.tick(15);
        assert.isUndefined(frameTimestamp);
        clock.tick(1);
        assert.equals(frameTimestamp, 16);
        assert.equals(clock.now, 1016);
    });

    it("runs to the next monotonic frame after system time changes", function () {
        const clock = FakeTimers.createClock(0);
        clock.setSystemTime(1000);

        clock.runToFrame();

        assert.equals(clock.now, 1016);
    });

    [1000, -1000].forEach((systemTime) => {
        it(`resets frame scheduling after changing system time to ${systemTime}`, function () {
            const start = 123;
            const clock = FakeTimers.createClock(start);
            clock.setSystemTime(systemTime);
            clock.reset();
            let frameTimestamp;

            clock.requestAnimationFrame((timestamp) => {
                frameTimestamp = timestamp;
            });
            clock.runToFrame();

            assert.equals(clock.now, start + 16);
            assert.equals(frameTimestamp, 16);
        });
    });
});

describe("Node Timer: ref(), unref(),hasRef()", function () {
    let clock;

    before(function () {
        if (!addTimerReturnsObject) {
            this.skip();
        }
        clock = FakeTimers.install();
    });

    afterEach(function () {
        clock.uninstall();
    });

    it("should return the ref status as true after initiation", function () {
        const stub = sinon.stub();
        const refStatusForTimeout = clock.setTimeout(stub, 0).hasRef();
        const refStatusForInterval = clock.setInterval(stub, 0).hasRef();
        assert.isTrue(refStatusForTimeout);
        assert.isTrue(refStatusForInterval);
        clock.uninstall();
    });

    it("should return the ref status as false after using unref", function () {
        const stub = sinon.stub();
        const refStatusForTimeout = clock.setTimeout(stub, 0).unref().hasRef();
        const refStatusForInterval = clock
            .setInterval(stub, 0)
            .unref()
            .hasRef();
        assert.isFalse(refStatusForInterval);
        assert.isFalse(refStatusForTimeout);
        clock.uninstall();
    });

    it("should return the ref status as true after using unref and then ref ", function () {
        const stub = sinon.stub();
        const refStatusForTimeout = clock
            .setTimeout(stub, 0)
            .unref()
            .ref()
            .hasRef();
        const refStatusForInterval = clock
            .setInterval(stub, 0)
            .unref()
            .ref()
            .hasRef();
        assert.isTrue(refStatusForInterval);
        assert.isTrue(refStatusForTimeout);
        clock.uninstall();
    });
});

describe("Intl API", function () {
    /**
     * Tester function to check if the globally hijacked Intl object is plugging into the faked Clock
     * @param {string} ianaTimeZone - IANA time zone name
     * @param {number} timestamp - UNIX timestamp
     * @returns {boolean} true when the formatted day is the first of the month
     */
    function isFirstOfMonth(ianaTimeZone, timestamp) {
        return (
            new Intl.DateTimeFormat(undefined, { timeZone: ianaTimeZone })
                .formatToParts(timestamp)
                .find((part) => part.type === "day").value === "1"
        );
    }

    let clock;

    before(function () {
        clock = FakeTimers.install();
    });

    after(function () {
        clock.uninstall();
    });

    it("Executes formatRange like normal", function () {
        const start = new Date(Date.UTC(2020, 0, 1, 0, 0));
        const end = new Date(Date.UTC(2020, 0, 1, 0, 1));
        const options = {
            timeZone: "UTC",
            hour12: false,
            hour: "numeric",
            minute: "numeric",
        };
        assert.equals(
            new Intl.DateTimeFormat("en-GB", options).formatRange(start, end),
            "00:00–00:01",
        );
    });

    it("Executes formatRangeToParts like normal", function () {
        const start = new Date(Date.UTC(2020, 0, 1, 0, 0));
        const end = new Date(Date.UTC(2020, 0, 1, 0, 1));
        const options = {
            timeZone: "UTC",
            hour12: false,
            hour: "numeric",
            minute: "numeric",
        };
        assert.equals(
            new Intl.DateTimeFormat("en-GB", options).formatRangeToParts(
                start,
                end,
            ),
            [
                { type: "hour", value: "00", source: "startRange" },
                { type: "literal", value: ":", source: "startRange" },
                { type: "minute", value: "00", source: "startRange" },
                { type: "literal", value: "–", source: "shared" },
                { type: "hour", value: "00", source: "endRange" },
                { type: "literal", value: ":", source: "endRange" },
                { type: "minute", value: "01", source: "endRange" },
            ],
        );
    });

    it("Executes resolvedOptions like normal", function () {
        const options = {
            timeZone: "UTC",
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
        };
        assert.equals(
            new Intl.DateTimeFormat("en-GB", options).resolvedOptions(),
            {
                locale: "en-GB",
                calendar: "gregory",
                numberingSystem: "latn",
                timeZone: "UTC",
                hour12: false,
                hourCycle: "h23",
                hour: "2-digit",
                minute: "2-digit",
            },
        );
    });

    it("formatToParts via isFirstOfMonth -> Returns true when passed a timestamp argument that is first of the month", function () {
        // June 1 04:00 UTC - Toronto is June 1 00:00
        assert.isTrue(
            isFirstOfMonth("America/Toronto", Date.UTC(2022, 5, 1, 4)),
        );
    });

    it("formatToParts via isFirstOfMonth -> Returns false when passed a timestamp argument that is not first of the month", function () {
        // June 1 00:00 UTC - Toronto is May 31 20:00
        assert.isFalse(isFirstOfMonth("America/Toronto", Date.UTC(2022, 5, 1)));
    });

    it("formatToParts via isFirstOfMonth -> Returns true when passed no timestamp and system time is first of the month", function () {
        // June 1 04:00 UTC - Toronto is June 1 00:00
        clock.now = Date.UTC(2022, 5, 1, 4);
        assert.isTrue(isFirstOfMonth("America/Toronto"));
    });

    it("formatToParts via isFirstOfMonth -> Returns false when passed no timestamp and system time is not first of the month", function () {
        // June 1 00:00 UTC - Toronto is May 31 20:00
        clock.now = Date.UTC(2022, 5, 1);
        assert.isFalse(isFirstOfMonth("America/Toronto"));
    });

    it("Executes supportedLocalesOf like normal", function () {
        assert.equals(
            Intl.DateTimeFormat.supportedLocalesOf(),
            //eslint-disable-next-line no-underscore-dangle
            clock._Intl.DateTimeFormat.supportedLocalesOf(),
        );
    });

    it("Creates a RelativeTimeFormat like normal", function () {
        if (typeof Intl?.RelativeTimeFormat === "undefined") {
            this.skip();
        }

        const rtf = new Intl.RelativeTimeFormat("en-GB", {
            numeric: "auto",
        });
        assert.equals(rtf.format(2, "day"), "in 2 days");
    });
});

describe("missing timers", function () {
    const timers = [
        "performance",
        "setTimeout",
        "setImmediate",
        "someWeirdlyNamedFutureTimer",
    ];

    timers.forEach((timer) => {
        it(`should throw on encountering timers in toFake not present in "global": [${timer}]`, function () {
            assert.exception(
                () => {
                    FakeTimers.withGlobal({ Date }).install({
                        toFake: [timer],
                    });
                },
                {
                    name: "ReferenceError",
                    message: `non-existent timers and/or objects cannot be faked: '${timer}'`,
                },
            );
        });

        it(`should ignore timers in toFake that are not present in "global" when passed the ignore flag: [${timer}]`, function () {
            FakeTimers.withGlobal({ Date }).install({
                ignoreMissingTimers: true,
                toFake: [timer],
            });
        });
    });

    if (environmentSupportsCallingBuiltInsOnAlternativeThis) {
        it("should throw on trying to install standard timers that are not present on the custom global", function () {
            assert.exception(() => {
                FakeTimers.withGlobal({ setTimeout, Date }).install({
                    toFake: ["setInterval"],
                });
            }, /cannot be faked: 'setInterval'/);
        });
    }

    describe("initialization", function () {
        beforeEach(function () {
            this.clock = FakeTimers.createClock();
        });

        it("clearTimeout works before timer state is initialized", function () {
            refute.exception(() => {
                this.clock.clearTimeout(1e12);
            });
        });

        it("setSystemTime works before timer state is initialized", function () {
            refute.exception(() => {
                this.clock.setSystemTime(1000);
            });
        });

        it("jump works before timer state is initialized", function () {
            refute.exception(() => {
                this.clock.jump(1000);
            });
        });

        it("runAll works before timer state is initialized", function () {
            refute.exception(() => {
                this.clock.runAll();
            });
        });
    });

    describe("Temporal (without Temporal in the global)", function () {
        it("throws when toFake includes Temporal and it is absent", function () {
            const FT = FakeTimers.withGlobal({ Date: globalThis.Date });
            assert.exception(
                () => FT.install({ toFake: ["Temporal"] }),
                /non-existent timers/,
            );
        });

        it("silently skips Temporal when ignoreMissingTimers is set", function () {
            const FT = FakeTimers.withGlobal({ Date: globalThis.Date });
            const clock = FT.install({
                toFake: ["Temporal"],
                ignoreMissingTimers: true,
            });
            assert.isUndefined(clock.Temporal);
            clock.uninstall();
        });

        it("tick() accepts a TemporalDuration-shaped object even when Temporal is absent from the global", function () {
            // Use a custom global without Temporal so isPresent.Temporal is false
            const clock = FakeTimers.withGlobal({
                Date: globalThis.Date,
            }).createClock(0);
            // duck-typed Duration: total({ unit: "millisecond" }) returns ms, no native Temporal required
            const duration = {
                total: ({ unit }) => (unit === "millisecond" ? 5000 : 5),
            };
            clock.tick(duration);
            assert.equals(clock.now, 5000);
        });
    });

    describe("Temporal.Now", function () {
        before(function () {
            if (!temporalPresent) {
                this.skip();
            }
        });

        describe("with createClock", function () {
            it("instant() reflects clock.now", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T00:00:00Z"),
                );
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    new Date("2025-01-01T00:00:00Z").getTime(),
                );
            });

            it("instant() advances with clock.tick", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T00:00:00Z"),
                );
                clock.tick(1000);
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    new Date("2025-01-01T00:00:01Z").getTime(),
                );
            });

            it("plainDateTimeISO() reflects setSystemTime", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-06-15T12:00:00Z"),
                );
                clock.setSystemTime(new Date("2030-03-20T08:30:00Z"));
                const pdt = clock.Temporal.Now.plainDateTimeISO("UTC");
                assert.equals(pdt.year, 2030);
                assert.equals(pdt.month, 3);
                assert.equals(pdt.day, 20);
                assert.equals(pdt.hour, 8);
                assert.equals(pdt.minute, 30);
            });

            it("Temporal constructors still work after createClock", function () {
                const clock = FakeTimers.createClock(0);
                const pd = new clock.Temporal.PlainDate(2025, 1, 1);
                assert.equals(pd.year, 2025);
            });

            it("createClock accepts a Temporal.Instant as start", function () {
                const instant = Temporal.Now.instant();
                const clock = FakeTimers.createClock(instant);
                assert.equals(clock.now, instant.epochMilliseconds);
            });

            it("setSystemTime accepts a Temporal.Instant", function () {
                const clock = FakeTimers.createClock(0);
                const instant = Temporal.Instant.fromEpochMilliseconds(
                    new Date("2030-06-01T00:00:00Z").getTime(),
                );
                clock.setSystemTime(instant);
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    instant.epochMilliseconds,
                );
            });

            it("setSystemTime accepts a Temporal.ZonedDateTime", function () {
                const clock = FakeTimers.createClock(0);
                const zdt = Temporal.Now.zonedDateTimeISO("UTC");
                clock.setSystemTime(zdt);
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    zdt.epochMilliseconds,
                );
            });

            it("setSystemTime accepts a Temporal.Instant even when Temporal is not faked", function () {
                // getEpoch handles epochMilliseconds independently of toFake
                const clock = FakeTimers.install({
                    now: 0,
                    toFake: ["Date"],
                });
                try {
                    const instant = Temporal.Instant.fromEpochMilliseconds(
                        new Date("2030-01-01T00:00:00Z").getTime(),
                    );
                    clock.setSystemTime(instant);
                    assert.equals(
                        clock.now,
                        new Date("2030-01-01T00:00:00Z").getTime(),
                    );
                } finally {
                    clock.uninstall();
                }
            });

            it("install accepts a Temporal.Instant as now", function () {
                const instant = Temporal.Instant.fromEpochMilliseconds(
                    new Date("2025-07-04T12:00:00Z").getTime(),
                );
                const clock = FakeTimers.install({
                    now: instant,
                    toFake: ["Temporal"],
                });
                try {
                    assert.equals(
                        Temporal.Now.instant().epochMilliseconds,
                        instant.epochMilliseconds,
                    );
                } finally {
                    clock.uninstall();
                }
            });

            it("timeZoneId() returns a string", function () {
                const clock = FakeTimers.createClock(0);
                assert.equals(typeof clock.Temporal.Now.timeZoneId(), "string");
            });

            it("plainTimeISO() reflects the faked clock", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T14:30:45Z"),
                );
                const pt = clock.Temporal.Now.plainTimeISO("UTC");
                assert.equals(pt.hour, 14);
                assert.equals(pt.minute, 30);
                assert.equals(pt.second, 45);
            });
        });

        describe("with install/uninstall", function () {
            it("replaces global Temporal.Now", function () {
                const clock = FakeTimers.install({
                    now: new Date("2025-01-01T00:00:00Z"),
                    toFake: ["Temporal"],
                });
                try {
                    assert.equals(
                        Temporal.Now.instant().epochMilliseconds,
                        new Date("2025-01-01T00:00:00Z").getTime(),
                    );
                } finally {
                    clock.uninstall();
                }
            });

            it("restores original Temporal.Now after uninstall", function () {
                const originalNow = Temporal.Now;
                const clock = FakeTimers.install({
                    now: new Date("2025-01-01T00:00:00Z"),
                    toFake: ["Temporal"],
                });
                clock.uninstall();
                assert.same(Temporal.Now, originalNow);
            });

            it("advances global Temporal.Now.instant with clock.tick", function () {
                const start = new Date("2025-01-01T00:00:00Z");
                const clock = FakeTimers.install({
                    now: start,
                    toFake: ["Temporal"],
                });
                try {
                    clock.tick(5000);
                    assert.equals(
                        Temporal.Now.instant().epochMilliseconds,
                        start.getTime() + 5000,
                    );
                } finally {
                    clock.uninstall();
                }
            });

            it("leaves Temporal.Now real when in toNotFake", function () {
                const realInstant = Temporal.Now.instant();
                const clock = FakeTimers.install({
                    now: new Date("2000-01-01T00:00:00Z"),
                    toNotFake: ["Temporal"],
                });
                try {
                    assert.isTrue(
                        Temporal.Now.instant().epochMilliseconds >=
                            realInstant.epochMilliseconds,
                    );
                } finally {
                    clock.uninstall();
                }
            });

            it("Temporal constructors still work after install", function () {
                const clock = FakeTimers.install({
                    now: new Date("2025-01-01T00:00:00Z"),
                    toFake: ["Temporal"],
                });
                try {
                    const pd = new Temporal.PlainDate(2025, 6, 15);
                    assert.equals(pd.year, 2025);
                    assert.equals(pd.month, 6);
                    assert.equals(pd.day, 15);
                } finally {
                    clock.uninstall();
                }
            });
        });

        describe("tick/jump with Temporal.Duration", function () {
            it("clock.tick accepts a Temporal.Duration", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T00:00:00Z"),
                );
                clock.tick(new Temporal.Duration(0, 0, 0, 0, 1, 30)); // 1h30m
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    new Date("2025-01-01T01:30:00Z").getTime(),
                );
            });

            it("clock.tick accepts a Temporal.Duration with seconds and ms", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T00:00:00Z"),
                );
                clock.tick(new Temporal.Duration(0, 0, 0, 0, 0, 0, 5, 500)); // 5.5s
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    new Date("2025-01-01T00:00:05.500Z").getTime(),
                );
            });

            it("clock.jump accepts a Temporal.Duration", function () {
                const clock = FakeTimers.createClock(
                    new Date("2025-01-01T00:00:00Z"),
                );
                clock.jump(new Temporal.Duration(0, 0, 0, 1)); // 1 day
                assert.equals(
                    clock.Temporal.Now.instant().epochMilliseconds,
                    new Date("2025-01-02T00:00:00Z").getTime(),
                );
            });

            it("clock.tick resolves calendar units (months) using relativeTo", function () {
                // February has 28 days in 2025; a 1-month duration from 2025-01-31
                // should land on 2025-02-28, not 2025-03-03
                const clock = FakeTimers.createClock(
                    new Date("2025-01-31T00:00:00Z"),
                );
                clock.tick(new Temporal.Duration(0, 1)); // 1 month
                const pdt = clock.Temporal.Now.plainDateISO("UTC");
                assert.equals(pdt.year, 2025);
                assert.equals(pdt.month, 2);
                assert.equals(pdt.day, 28);
            });

            it("clock.tickAsync accepts a Temporal.Duration", async function () {
                const clock = FakeTimers.install({
                    now: new Date("2025-01-01T00:00:00Z"),
                    toFake: ["Temporal", "setTimeout"],
                });
                try {
                    await clock.tickAsync(
                        new Temporal.Duration(0, 0, 0, 0, 0, 1), // 1 minute
                    );
                    assert.equals(
                        Temporal.Now.instant().epochMilliseconds,
                        new Date("2025-01-01T00:01:00Z").getTime(),
                    );
                } finally {
                    clock.uninstall();
                }
            });
        });

        describe("with withGlobal", function () {
            it("fakes Temporal.Now on a custom global", function () {
                const customGlobal = {
                    Temporal: globalThis.Temporal,
                    Date: globalThis.Date,
                };
                const FT = FakeTimers.withGlobal(customGlobal);
                const clock = FT.install({
                    now: new Date("2025-01-01T00:00:00Z"),
                    toFake: ["Temporal"],
                });
                try {
                    assert.equals(
                        customGlobal.Temporal.Now.instant().epochMilliseconds,
                        new Date("2025-01-01T00:00:00Z").getTime(),
                    );
                } finally {
                    clock.uninstall();
                }
            });
        });
    });
});
