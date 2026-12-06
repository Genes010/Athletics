import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { useStore } from "./store";

// Foutmelder: elke onverwachte fout zichtbaar maken (handig op iPad, waar geen
// console is). Klik op de melding om hem te sluiten.
function showError(msg: string) {
  try {
    useStore.getState().set({ status: `Fout: ${msg}` });
  } catch {
    /* store nog niet klaar */
  }
}
window.addEventListener("error", (e) => showError(e.message || String(e.error)));
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { message?: string } | undefined;
  showError(r?.message ?? String(e.reason));
});

class Boundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message };
  }
  render() {
    if (this.state.err)
      return (
        <div style={{ padding: 24, color: "#fff", font: "16px system-ui" }}>
          <h2>Er ging iets mis</h2>
          <p>{this.state.err}</p>
          <button onClick={() => location.reload()}>Opnieuw laden</button>
        </div>
      );
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </React.StrictMode>,
);
