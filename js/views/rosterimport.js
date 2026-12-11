// Shared: camera / image buttons and the roster-from-photo review sheet.
import { html, nothing, render, toast, guard, openSheet, closeSheet } from '../state.js';
import { icon } from '../ui.js';
import { POSITIONS } from '../engine.js';
import { newId } from '../store.js';
import { readImage, parseRoster } from '../ocr.js';

// Two buttons: open the camera directly, or pick an existing image/screenshot.
export function photoButtons(onFile, { takeLabel = 'Take photo', chooseLabel = 'Choose image', cls = '' } = {}) {
  const pick = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onFile(f); };
  return html`<div class="row photo-btns ${cls}">
    <label class="btn grow">${icon.camera}${takeLabel}<input type="file" accept="image/*" capture="environment" hidden @change=${pick}></label>
    <label class="btn ghost grow">${icon.image}${chooseLabel}<input type="file" accept="image/*" hidden @change=${pick}></label>
  </div>`;
}

// Reads the photo, lets the user fix the list, then calls apply() with the merged roster.
// opts: { current: [{id,name,number}], canOrder: bool, apply: async ({ roster, ids, rows, asOrder, setDef, replace }) }
export function rosterImportSheet(file, opts) {
  const current = opts.current || [];
  const onlyPlaceholders = current.every((p) => /^Batter \d+$/.test(p.name));
  const st = { url: URL.createObjectURL(file), status: 'Preparing photo', progress: 0, rows: null, err: '', busy: true, replace: opts.canOrder && onlyPlaceholders, asOrder: !!opts.canOrder, setDef: !!opts.canOrder };
  readImage(file, (m) => { st.status = m.status; st.progress = m.progress; render(); })
    .then((text) => {
      st.rows = parseRoster(text);
      st.err = st.rows.length ? '' : 'No names or numbers found. Try a closer, straighter photo in good light, or type the players in.';
    })
    .catch((e) => { console.error(e); st.err = "The text reader couldn't load. Check your connection and try again."; })
    .finally(() => { st.busy = false; render(); });

  const kept = () => (st.rows || []).filter((r) => r.keep && (r.name.trim() || r.number != null));
  const close = () => { URL.revokeObjectURL(st.url); closeSheet(); };
  const save = async () => {
    const rows = kept();
    if (!rows.length) return toast('Tick at least one player.', 'warn');
    const roster = st.replace ? [] : current.map((p) => ({ ...p }));
    const ids = [];
    for (const r of rows) {
      const number = r.number === '' || r.number == null ? null : +r.number;
      const name = r.name.trim() || (number != null ? `#${number}` : 'Player');
      const match = number != null && roster.find((p) => p.number === number);
      if (match) { match.name = name; ids.push(match.id); } else { const p = { id: `o_${newId()}`, name, number }; roster.push(p); ids.push(p.id); }
    }
    await guard(() => opts.apply({ roster, ids, rows, asOrder: st.asOrder, setDef: st.setDef, replace: st.replace }), `${rows.length} player${rows.length === 1 ? '' : 's'} added`);
    close();
  };
  const hasPos = () => (st.rows || []).some((r) => r.keep && r.pos);
  openSheet({
    title: 'Import roster',
    onClose: () => URL.revokeObjectURL(st.url),
    body: () => html`
      <img src=${st.url} alt="Roster photo" style="width:100%;max-height:180px;object-fit:contain;border-radius:12px;background:var(--ice)">
      ${st.busy ? html`<div style="margin:16px 0"><div class="row between small"><b>${st.status}…</b><span class="muted">${Math.round(st.progress * 100)}%</span></div>
          <div class="avail-bar" style="margin-top:6px"><i style="width:${Math.round(st.progress * 100)}%;background:var(--royal)"></i></div>
          <p class="tiny muted">The first time takes a little longer while the text reader downloads.</p></div>` : nothing}
      ${st.err ? html`<p class="err" style="margin-top:14px">${st.err}</p>` : nothing}
      ${st.rows?.length ? html`
        <p class="small muted" style="margin:14px 0 8px">Check each line and fix anything misread. Untick lines that aren't players.</p>
        <div class="list">${st.rows.map((r, i) => html`<div class="item" style="gap:8px;padding:8px 10px;${r.keep ? '' : 'opacity:.55'}">
          <input type="checkbox" aria-label="Include" .checked=${r.keep} @change=${(e) => { r.keep = e.target.checked; render(); }} style="width:20px;height:20px;flex:none">
          <input class="in" style="width:54px;flex:none;min-height:38px;padding:6px" inputmode="numeric" aria-label="Number" placeholder="#" .value=${r.number ?? ''} @input=${(e) => { const v = e.target.value.replace(/\D/g, ''); r.number = v === '' ? null : +v; }}>
          <input class="in grow" style="min-height:38px;padding:6px 8px;min-width:0" aria-label="Name" .value=${r.name} @input=${(e) => { r.name = e.target.value; }}>
          <select class="in" style="width:62px;flex:none;min-height:38px;padding:4px" aria-label="Position" @change=${(e) => { r.pos = e.target.value || null; render(); }}>
            <option value="">–</option>${POSITIONS.map((p) => html`<option ?selected=${r.pos === p}>${p}</option>`)}</select>
          <span class="tiny muted" style="width:14px;flex:none">${i + 1}</span>
        </div>`)}</div>
        <button class="btn ghost sm" style="margin-top:10px" @click=${() => { st.rows.push({ number: null, name: '', pos: null, keep: true }); render(); }}>${icon.plus}Add a line</button>
        <div class="stack small" style="margin-top:14px">
          ${current.length ? html`<label class="row"><input type="checkbox" .checked=${st.replace} @change=${(e) => { st.replace = e.target.checked; }}> Replace the ${current.length} players already listed</label>` : nothing}
          ${opts.canOrder ? html`<label class="row"><input type="checkbox" .checked=${st.asOrder} @change=${(e) => { st.asOrder = e.target.checked; }}> Use this order as their batting order</label>` : nothing}
          ${opts.canOrder && hasPos() ? html`<label class="row"><input type="checkbox" .checked=${st.setDef} @change=${(e) => { st.setDef = e.target.checked; }}> Put players at the positions shown</label>` : nothing}
          ${opts.note ? html`<p class="tiny muted">${opts.note}</p>` : nothing}
        </div>` : nothing}`,
    foot: () => html`<button class="btn ghost" @click=${close}>Cancel</button><button class="btn" ?disabled=${st.busy || !kept().length} @click=${save}>Add ${kept().length || ''} players</button>`,
  });
}
