// In-app confirm and text prompts, used in place of the browser's window.confirm / window.prompt.
type Opts = { ok?: string; cancel?: string; danger?: boolean };

function openDialog(message: string, input: string | null, o: Opts): Promise<string | null> {
  return new Promise((resolve) => {
    const prev = document.activeElement as HTMLElement | null;
    const wrap = document.createElement("div");
    wrap.className = "ad-overlay";
    const box = document.createElement("div");
    box.className = "ad-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", message);
    const msg = document.createElement("p");
    msg.className = "ad-msg";
    msg.textContent = message;
    box.appendChild(msg);
    let field: HTMLInputElement | null = null;
    if (input !== null) {
      field = document.createElement("input");
      field.type = "text";
      field.value = input;
      field.className = "ad-input";
      field.setAttribute("aria-label", message);
      box.appendChild(field);
    }
    const row = document.createElement("div");
    row.className = "ad-actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "ad-btn";
    cancelBtn.textContent = o.cancel ?? "Cancel";
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = `ad-btn ${o.danger ? "ad-danger" : "ad-ok"}`;
    okBtn.textContent = o.ok ?? "OK";
    row.append(cancelBtn, okBtn);
    box.appendChild(row);
    wrap.appendChild(box);
    document.body.appendChild(wrap);

    const focusables: HTMLElement[] = [field, cancelBtn, okBtn].filter((x): x is HTMLInputElement | HTMLButtonElement => x !== null);
    const done = (v: string | null) => {
      document.removeEventListener("keydown", onKey, true);
      wrap.remove();
      prev?.focus?.();
      resolve(v);
    };
    const submit = () => done(field ? field.value : "");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); done(null); return; }
      if (e.key === "Enter" && e.target !== cancelBtn) { e.preventDefault(); submit(); return; }
      if (e.key === "Tab") {
        const i = focusables.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        const next = e.shiftKey ? (i <= 0 ? focusables.length - 1 : i - 1) : (i + 1) % focusables.length;
        focusables[next]?.focus();
      }
    };
    cancelBtn.addEventListener("click", () => done(null));
    okBtn.addEventListener("click", submit);
    document.addEventListener("keydown", onKey, true);
    (field ?? cancelBtn).focus();
  });
}

/** Resolves true when the user confirms, false when they cancel. */
export function askConfirm(message: string, opts: Opts = {}): Promise<boolean> {
  return openDialog(message, null, { ok: opts.ok ?? "Delete", cancel: opts.cancel, danger: opts.danger ?? true }).then((v) => v !== null);
}

/** Resolves with the typed text, or null when cancelled. */
export function askText(label: string, value: string): Promise<string | null> {
  return openDialog(label, value, { ok: "Save", danger: false });
}
