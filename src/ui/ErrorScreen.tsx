import { Component, type ReactNode } from 'react';
import { downloadText } from './files';
import { readStored, writeStored } from './storage';

/** Where the game autosaves. */
export const SAVE_KEY = 'ukraine-wargame-save-v2';

/** Shown instead of a blank page if drawing the game ever fails. Offers the ways back. */
export class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const saved = readStored(SAVE_KEY);
    return (
      <div className="overlay">
        <div className="welcome" role="alertdialog" aria-label="Something went wrong">
          <h2>Something went wrong</h2>
          <p>The game could not be drawn. Reloading usually brings back your last autosave.</p>
          <p className="hint">{error.message}</p>
          <div className="buttons">
            <button className="primary" onClick={() => location.reload()}>
              Reload
            </button>
            {saved && <button onClick={() => downloadText('fourteen-days-autosave.json', saved)}>Download the autosave</button>}
            <button
              onClick={() => {
                writeStored(SAVE_KEY, null);
                location.reload();
              }}
            >
              Discard it and start again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
