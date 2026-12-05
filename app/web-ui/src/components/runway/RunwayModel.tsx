import type { CSSProperties } from "react";
import type { Look } from "../../api/catalog";

import { ProductPin } from "./ProductPin";

interface Props {
  look: Look;
  index: number;
}
export function RunwayModel({ look, index }: Props) {
  const label = `Look ${index + 1}: ${look.name}`;
  return (
    <div
      aria-hidden="true"
      className="rw__model"
      data-index={index}
      data-rw-model=""
    >
      <span aria-hidden="true" className="rw__shadow" />
      <div
        className="rw__figure"
        style={{ "--rw-ar": "0.5625" } as CSSProperties}
      >
        <div className="rw__art">
          <img
            data-model-image=""
            decoding="async"
            draggable="false"
            height="1956"
            loading="eager"
            sizes="(min-width: 1800px) 540px, (min-width: 750px) 420px, 320px"
            width="1100"
            src={look.image}
            alt={look.name}
            srcSet={look.image + " 640w, " + look.imageLarge + " 1080w"}
          />
          <button
            className="rw__hit"
            data-rw-go={index}
            tabIndex={-1}
            type="button"
            aria-label={label}
          />
        </div>
      </div>
    </div>
  );
}
export function RunwayHero({ look, index }: Props) {
  const label = `Look ${index + 1}: ${look.name}`;
  return (
    <div
      className={index === 0 ? "rw__hero is-on" : "rw__hero"}
      data-index={index}
      data-rw-hero=""
      data-probe={look.image}
      data-name={look.name}
      data-label={label}
    >
      <div className="rw__morph">
        <span aria-hidden="true" className="rw__shadow" />
        <div
          className="rw__figure"
          style={{ "--rw-ar": "0.5625" } as CSSProperties}
        >
          <div className="rw__art">
            <img
              data-model-image=""
              decoding="async"
              draggable="false"
              height="1956"
              loading="eager"
              sizes="(min-width: 1800px) 540px, (min-width: 750px) 420px, 320px"
              width="1100"
              src={look.image}
              alt={look.name}
              srcSet={look.image + " 640w, " + look.imageLarge + " 1080w"}
            />
            <button
              className="rw__zoom"
              data-rw-zoom=""
              tabIndex={-1}
              type="button"
              aria-label={"View look: " + look.name}
            />
            <div className="rw__pins">
              {look.items.map((item) => (
                <ProductPin key={item.position} item={item} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
