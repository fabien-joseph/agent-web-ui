import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { UsageIndicator } from './UsageIndicator.tsx';

describe('UsageIndicator', () => {
  it('renders nothing without usage', () => {
    const { container } = render(<UsageIndicator usage={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows percent, tokens and cost with an exact tooltip', async () => {
    render(
      <UsageIndicator
        usage={{
          usedTokens: 15_360,
          contextSize: 128_000,
          cost: { amount: 0.02, currency: 'USD' },
        }}
      />,
    );
    const el = screen.getByTestId('usage');
    expect(el).toHaveTextContent('12% · 15k/128k · $0.02');
    await userEvent.hover(el);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '15,360 of 128,000 tokens used (12%) · cost $0.02',
    );
    expect(el).toHaveClass('usage-ok');
  });

  it.each([
    [69_000, 'usage-ok'],
    [70_000, 'usage-warn'],
    [89_000, 'usage-warn'],
    [90_000, 'usage-danger'],
  ])('uses the right level at %i/100000 tokens', (usedTokens, className) => {
    render(<UsageIndicator usage={{ usedTokens, contextSize: 100_000 }} />);
    expect(screen.getByTestId('usage')).toHaveClass(className);
  });
});
