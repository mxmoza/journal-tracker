import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataControls } from '../src/components/DataControls';

describe('tes données', () => {
  it("propose l'export et une suppression qui exige SUPPRIMER", () => {
    const html = renderToStaticMarkup(<DataControls deleteAccount={async () => {}} />);
    expect(html).toContain('href="/settings/export"');
    expect(html).toContain('pattern="SUPPRIMER"');
    expect(html).toContain('pas réversible');
  });
});
