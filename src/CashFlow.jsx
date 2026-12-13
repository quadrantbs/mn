import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cashFlow, axisLabel } from "./cashFlowData.js";
import { monthLabel, rupiah } from "./ledger";

function rangeLabel(first, last) {
  const from =
    monthLabel(first, true) +
    (first.slice(0, 4) === last.slice(0, 4) ? "" : " " + first.slice(0, 4));
  return from + " – " + monthLabel(last, true) + " " + last.slice(0, 4);
}

export function CashFlow({ rows, month, current, setMonth }) {
  const { count, selectedIndex, ticks, at } = useMemo(
    () => cashFlow(rows, month, current),
    [rows, month, current]
  );
  const plot = useRef(null);
  const [columns, setColumns] = useState(6);
  const [offset, setOffset] = useState(0);
  const [focused, setFocused] = useState(null);
  const first = Math.min(offset, count - columns);
  const end = first + columns;

  useLayoutEffect(() => {
    const el = plot.current;
    const resize = () => setColumns(el.clientWidth < 330 ? 4 : 6);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = plot.current;
    const width = el.getBoundingClientRect().width / columns;
    const left = selectedIndex * width;
    // Keep a visible selection in place, including after a tap on an older month.
    if (left < el.scrollLeft - 1) el.scrollLeft = left;
    else if (left + width > el.scrollLeft + el.clientWidth + 1)
      el.scrollLeft = left + width - el.clientWidth;
    setOffset(Math.round(el.scrollLeft / width));
  }, [columns, count, selectedIndex, month]);

  function move(direction) {
    const el = plot.current;
    el.scrollTo({
      left: (first / columns + direction) * el.getBoundingClientRect().width,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  // WebKit can jump when snap targets disappear. Use free scrolling for
  // long timelines where we render only the months around the viewport.
  const windowed = count > 120;
  const start = windowed ? Math.max(0, first - 12) : 0;
  const limit = windowed ? Math.min(count, end + 12) : count;
  return (
    <section className="card trends">
      <div className="row">
        <h2>Cash flow</h2>
        <div className="legend">
          <span>Income</span>
          <span>Expenses</span>
        </div>
      </div>
      <div className="cash-chart">
        <div className="cash-axis">
          {ticks.map((value) => (
            <span key={value} title={rupiah(value)}>
              {axisLabel(value)}
            </span>
          ))}
        </div>
        <div className="cash-viewport">
          <div
            className={windowed ? "plot" : "plot snap-months"}
            role="region"
            aria-label="Monthly cash flow"
            ref={plot}
            onScroll={(event) => {
              const el = event.currentTarget;
              setOffset(
                Math.max(
                  0,
                  Math.round((el.scrollLeft * columns) / el.getBoundingClientRect().width)
                )
              );
              setFocused(null);
            }}
          >
            <div className="cash-track" style={{ width: (count * 100) / columns + "%" }}>
              {Array.from({ length: limit - start }, (_, i) => {
                const index = start + i;
                const d = at(index);
                return (
                  <button
                    type="button"
                    key={d.date}
                    style={{ width: 100 / count + "%", left: (index * 100) / count + "%" }}
                    aria-pressed={month === d.date}
                    aria-label={
                      monthLabel(d.date) +
                      ", income " +
                      rupiah(d.income) +
                      ", expenses " +
                      rupiah(d.expense)
                    }
                    onMouseEnter={() => setFocused(d)}
                    onMouseLeave={() => setFocused(null)}
                    onFocus={() => setFocused(d)}
                    onBlur={() => setFocused(null)}
                    onClick={() => {
                      setFocused(d);
                      setMonth(d.date);
                    }}
                  >
                    <div>
                      <i style={{ height: (100 * d.income) / ticks[0] + "%" }} />
                      <i style={{ height: (100 * d.expense) / ticks[0] + "%" }} />
                    </div>
                    <small>{monthLabel(d.date, true)}</small>
                  </button>
                );
              })}
            </div>
          </div>
          {!rows.length && <p>Add your first transaction to see your cash flow.</p>}
        </div>
      </div>
      <div className="row cash-nav">
        <button
          type="button"
          aria-label="Show earlier months"
          disabled={first === 0}
          onClick={() => move(-1)}
        >
          <ChevronLeft />
        </button>
        <div>
          <b>{rangeLabel(at(first).date, at(end - 1).date)}</b>
          <small>
            {focused
              ? monthLabel(focused.date, true) +
                " · In " +
                rupiah(focused.income) +
                " · Out " +
                rupiah(focused.expense)
              : "Select a month to view its activity"}
          </small>
        </div>
        <button
          type="button"
          aria-label="Show later months"
          disabled={end === count}
          onClick={() => move(1)}
        >
          <ChevronRight />
        </button>
      </div>
    </section>
  );
}
