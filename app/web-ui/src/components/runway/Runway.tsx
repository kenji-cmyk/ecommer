import type { Look } from "../../api/catalog";
import { useLayoutEffect, useRef } from "react";
import { registerRunway, type BagItem, type RunwayElement } from "../../lib/runway";
import { RunwayModel, RunwayHero } from "./RunwayModel";
import { LookPanel } from "./LookPanel";

interface Props {
  looks: Look[];
  addToBag: (items: BagItem[]) => Promise<void>;
  authorizeAdd: () => Promise<boolean>;
  accountId: string | null;
}

export function Runway({ looks, addToBag, authorizeAdd, accountId }: Props) {
  const section = useRef<RunwayElement>(null);
  useLayoutEffect(() => {
    registerRunway();
    section.current?.configureActions({ add: addToBag, authorize: authorizeAdd, accountId });
  }, [addToBag, authorizeAdd, accountId]);
  return (
    <runway-section
      ref={section}
      className="rw rw--add-icon rw--popup rw--list has-dividers has-border"
      data-after-add="stay"
      data-autoplay="true"
      data-blur="true"
      data-bundle-code=""
      data-feel="balanced"
      data-fit="true"
      data-height-mode="original"
      data-height-vh="100"
      data-mblur="true"
      data-mheight-mode="custom"
      data-mheight-vh="109"
      data-msg-choose="Pick a size for: [items]"
      data-msg-error="Couldn’t add to bag. Please try again."
      data-msg-soldout="Sold out"
      data-mstyle="classic"
      data-reflect="false"
      data-speed="5000"
      data-style="ring"
      id="Runway-template--28035983671601__the_runway_wdM8BG"
    >
      <div className="rw__sticky">
        <div className="rw__grid">
          <div className="rw__left">
            <div className="rw__head">
              <div className="rw__intro">
                <h2 className="rw__title">{"Try the Look."}</h2>
                <p className="rw__sub">
                  {"Six looks, styled head to toe. Tap a pin to see the piece."}
                </p>
              </div>
              <span
                aria-atomic="true"
                aria-live="polite"
                className="rw__sr"
                data-rw-live=""
              />
            </div>
            <div
              aria-label="Try the Look. — use arrow keys or swipe to change look"
              aria-roledescription="carousel"
              className="rw__stage"
              data-rw-stage=""
              role="region"
              tabIndex={0}
            >
              <div className="rw__actors" data-rw-actors="">
                {looks.map((look, index) => (
                  <RunwayModel key={look.ID} look={look} index={index} />
                ))}
              </div>
              <div className="rw__heroes" data-rw-heroes="">
                {looks.map((look, index) => (
                  <RunwayHero key={look.ID} look={look} index={index} />
                ))}
              </div>
              <span aria-hidden="true" className="rw__sweep" />
              <span aria-hidden="true" className="rw__cursor" data-rw-cursor="">
                <span className="rw__cursor-in">
                  <span className="rw__cursor-label rw__cursor-drag">
                    {"Drag"}
                  </span>
                  <span className="rw__cursor-label rw__cursor-view">
                    {"View"}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" className="rw__walk">
                <span className="rw__walk-line" />
              </span>
            </div>
            <div className="rw__controls">
              <button
                aria-label="Previous look"
                className="rw__icon"
                data-rw-prev=""
                type="button"
              >
                <svg
                  aria-hidden="true"
                  fill="none"
                  focusable="false"
                  height="14"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.3"
                  width="26"
                  viewBox="0 0 26 14"
                >
                  <path d="M25 7H1M7 1L1 7l6 6" />
                </svg>
              </button>
              <div className="rw__ticks">
                {looks.map((look, index) => (
                  <button
                    key={look.ID}
                    className="rw__tick"
                    data-rw-tick={index}
                    aria-current={index === 0}
                    aria-label={`Look ${index + 1}: ${look.name}`}
                    type="button"
                  >
                    <span className="rw__tick-bar" aria-hidden="true" />
                    <span className="rw__tick-label" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                      <span className="rw__tick-name">{"  " + look.name}</span>
                    </span>
                  </button>
                ))}
              </div>
              <button
                aria-label="Autoplay"
                aria-pressed="false"
                className="rw__icon rw__auto"
                data-rw-auto=""
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="rw__i-play"
                  fill="currentColor"
                  focusable="false"
                  height="14"
                  width="14"
                  viewBox="0 0 24 24"
                >
                  <path d="M7 4.5v15l12.5-7.5z" />
                </svg>
                <svg
                  aria-hidden="true"
                  className="rw__i-pause"
                  fill="currentColor"
                  focusable="false"
                  height="14"
                  width="14"
                  viewBox="0 0 24 24"
                >
                  <path d="M6.5 4.5h3.5v15H6.5zM14 4.5h3.5v15H14z" />
                </svg>
              </button>
              <button
                aria-label="Next look"
                className="rw__icon"
                data-rw-next=""
                type="button"
              >
                <svg
                  aria-hidden="true"
                  fill="none"
                  focusable="false"
                  height="14"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.3"
                  width="26"
                  viewBox="0 0 26 14"
                >
                  <path d="M1 7h24M19 1l6 6-6 6" />
                </svg>
              </button>
            </div>
            <div
              aria-hidden="true"
              aria-label="View look"
              className="rw__lb"
              data-rw-lb=""
              data-word="Look"
              role="region"
            >
              <div className="rw__lb-stage" data-rw-lb-stage="" />
              <div className="rw__lb-top">
                <p className="rw__lb-cap">
                  <span className="rw__lb-kicker" data-rw-lb-kicker="" />
                  <span className="rw__lb-name" data-rw-lb-name="" />
                </p>
                <button
                  aria-label="Close"
                  className="rw__lb-close"
                  data-rw-zoom-close=""
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    focusable="false"
                    height="16"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.5"
                    width="16"
                    viewBox="0 0 24 24"
                  >
                    <path d="M5 5l14 14M19 5L5 19" />
                  </svg>
                </button>
              </div>
              <p className="rw__lb-hint">{"Tap a dot to shop the piece"}</p>
            </div>
          </div>
          <aside aria-label="In this look" className="rw__panel has-rule">
            <div className="rw__panel-inner">
              <div className="rw__panel-head">
                <h3 className="rw__panel-title">{"In this look"}</h3>
                <span className="rw__label" data-rw-pieces="" />
              </div>
              {looks.map((look, index) => (
                <LookPanel key={look.ID} look={look} index={index} />
              ))}
            </div>
          </aside>
        </div>
      </div>
    </runway-section>
  );
}
