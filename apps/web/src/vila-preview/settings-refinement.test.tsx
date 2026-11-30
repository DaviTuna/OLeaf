import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { defaultPreferences } from "./appearance";
import { SettingsView } from "./SettingsView";
import { CreditsPanel, copyDiscord, observeCreditDecoration } from "./CreditsPanel";

it("renders accessible theme previews and one credits opener", () => {
  const html = renderToStaticMarkup(<SettingsView preferences={defaultPreferences} onChange={vi.fn()} draft={undefined} onPreview={vi.fn()} onSaveColor={vi.fn()} onCancelColor={vi.fn()} reduced={false} storageError={false}/>);
  expect(html).not.toContain("v-breadcrumb");
  expect(html.match(/class="theme-sample /g)).toHaveLength(4);
  expect(html).toContain('aria-pressed="true"');
  expect(html.match(/aria-label="Créditos"/g)).toHaveLength(1);
  expect(html).toContain("Modo Oleaf");
  expect(html).not.toContain(">Sistema<");
  expect(html).toMatch(/disabled=""[^>]*aria-label="Tema secreto bloqueado"/);
  for (const name of ["Floresta","Mar","Subaquático","Deserto","Vulcânico","Floresta encantada","Reino Doce","Espaço"]) expect(html).toContain(`aria-label="${name},`);
  expect(html).toMatch(/aria-label="Floresta, Verde"[^>]*aria-pressed="true"/);
});
it.each(["light", "ultra"] as const)("indicates the current custom accent separately from picker visibility in %s", theme => {
  const render = (draft?: string) => renderToStaticMarkup(<SettingsView
    preferences={{...defaultPreferences, theme, accent:"#9069B4"}} draft={draft}
    onChange={vi.fn()} onPreview={vi.fn()} onSaveColor={vi.fn()} onCancelColor={vi.fn()} reduced={false} storageError={false}/>);
  const customButton = (html:string) => html.match(/<button[^>]*aria-label="Cor personalizada"[^>]*>/)?.[0];
  expect(customButton(render())).toContain("custom chosen");
  expect(customButton(render())).toContain('aria-pressed="true"');
  expect(customButton(render())).toContain('aria-expanded="false"');
  expect(customButton(render("#5895F8"))).toContain('aria-pressed="false"');
  expect(render("#5895F8")).toMatch(/aria-label="Azul"[^>]*aria-pressed="true"/);
});
it("preserves contact handles, original portrait and attributions without an internal brand", () => {
  const html = renderToStaticMarkup(<CreditsPanel motion={false} opener={{} as HTMLButtonElement} onClose={vi.fn()} secretUnlocked={false} onUnlock={vi.fn()}/>);
  for (const label of ["@tuna_", "https://www.instagram.com/tuna_/", "Abrir", "tiotukas_", "Copiar", "Foto de Davi Tuna", "visual:", "TTKPRODUCTIONS"]) expect(html).toContain(label);
  expect(html).toMatch(/<button[^>]*>mkrbv<\/button>/);
  expect(html).not.toContain("OLeaf");
  expect(html).toContain('aria-label="Fechar painel"');
});
it("copies the exact handle and returns actionable failure feedback", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  expect(await copyDiscord({writeText})).toBe("Copiado");
  expect(writeText).toHaveBeenCalledWith("tiotukas_");
  writeText.mockRejectedValue(new Error());
  expect(await copyDiscord({writeText})).toContain("Não foi possível");
  expect(await copyDiscord(undefined)).toContain("Não foi possível");
});
it("pauses decoration offscreen and while hidden and detaches both subscriptions", () => {
  let notify!: (visible: boolean) => void;
  const stop = vi.fn(), change = vi.fn();
  const view = new EventTarget();
  let focused = false;
  const visibility = Object.assign(new EventTarget(), {hidden:false, defaultView:view, hasFocus:() => focused});
  const dispose = observeCreditDecoration(visibility, listener => { notify = listener; return stop; }, change);
  notify(true); expect(change).toHaveBeenLastCalledWith(false);
  focused = true; view.dispatchEvent(new Event("focus"));
  expect(change).toHaveBeenLastCalledWith(true);
  focused = false; view.dispatchEvent(new Event("blur"));
  expect(change).toHaveBeenLastCalledWith(false);
  visibility.hidden = true; visibility.dispatchEvent(new Event("visibilitychange"));
  expect(change).toHaveBeenLastCalledWith(false);
  focused = true; view.dispatchEvent(new Event("focus"));
  expect(change).toHaveBeenLastCalledWith(false);
  notify(false); visibility.hidden = false; visibility.dispatchEvent(new Event("visibilitychange"));
  expect(change).toHaveBeenLastCalledWith(false);
  dispose(); expect(stop).toHaveBeenCalledOnce();
  change.mockClear(); view.dispatchEvent(new Event("blur")); view.dispatchEvent(new Event("focus"));
  expect(change).not.toHaveBeenCalled();
  change.mockClear(); visibility.dispatchEvent(new Event("visibilitychange")); expect(change).not.toHaveBeenCalled();
});
