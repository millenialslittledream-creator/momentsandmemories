import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import TemplateRenderer from './TemplateRenderer';
import { eviteTemplates } from '@/data/eviteTemplates';

const legacyPreWeddingCard = eviteTemplates.find((template) => template.id === 'pw-one')!;

describe('pre-wedding card names', () => {
  it('prints the shared bride-name answer on older card designs', () => {
    render(<TemplateRenderer template={legacyPreWeddingCard} formData={{ brideName: 'Aisha' }} />);
    expect(screen.getByText('Aisha')).toBeInTheDocument();
  });

  it('still prints names saved by the previous pre-wedding form', () => {
    render(<TemplateRenderer template={legacyPreWeddingCard} formData={{ celebrantName: 'Aisha' }} />);
    expect(screen.getByText('Aisha')).toBeInTheDocument();
  });
});