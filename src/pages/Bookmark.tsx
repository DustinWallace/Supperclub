import { useRef, useState } from "react";
import { bookmarkletHref } from "../lib/bookmarkImport";

export function Bookmark() {
  const code = bookmarkletHref(window.location.origin);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [copyLabel, setCopyLabel] = useState("Copy the code");

  function onCopy() {
    const box = boxRef.current;
    box?.focus();
    box?.select();
    navigator.clipboard?.writeText(code).then(
      () => setCopyLabel("Copied"),
      () => setCopyLabel("Copy the code"),
    );
  }

  return (
    <section className="bookmark-page">
      <div className="page-head">
        <h1>Get the button</h1>
        <p>
          Drag <strong>Save to Supperclub</strong> to your bookmarks bar. On a recipe page, click it. The recipe opens
          here so you can edit it before saving. The picture stays a placeholder.
        </p>
      </div>
      <p>
        {/* React blocks javascript: links, so the address is set on the element itself. */}
        <a
          className="btn primary bookmark-drag"
          href="#bookmark"
          ref={(node) => node?.setAttribute("href", code)}
        >
          Save to Supperclub
        </a>
      </p>
      <p>The button reads the recipe in your browser. It does not send anything to the recipe site.</p>
      <h2>iPhone Safari</h2>
      <p>Safari on iPhone has no bookmarks bar to drag to.</p>
      <ol>
        <li>Copy the button code.</li>
        <li>Bookmark any page.</li>
        <li>Edit that bookmark and paste the code in place of the address.</li>
      </ol>
      <textarea ref={boxRef} className="bookmark-code" readOnly value={code} aria-label="Button code" />
      <p>
        <button className="btn" type="button" onClick={onCopy}>
          {copyLabel}
        </button>
      </p>
      <p>
        <a className="btn" href="#recipes">
          Back to recipes
        </a>
      </p>
    </section>
  );
}
