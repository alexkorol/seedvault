import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import srefsData from './data/srefs.json';

describe('Seed Vault legacy v1 App', () => {
  const writeTextMock = jest.fn();

  beforeEach(() => {
    writeTextMock.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
  });

  test('renders all legacy SREF cards from srefs.json', () => {
    const { container } = render(<App />);
    const cards = container.querySelectorAll('.sref-card');
    expect(cards.length).toBe(srefsData.length);
    expect(screen.getByText(srefsData[0].description)).toBeInTheDocument();
  });

  test('toggles between dark and light themes', () => {
    const { container } = render(<App />);
    const appRoot = container.querySelector('.App');
    const toggleBtn = container.querySelector('.theme-toggle');

    expect(appRoot).toHaveClass('dark');
    fireEvent.click(toggleBtn);
    expect(appRoot).toHaveClass('light');
    fireEvent.click(toggleBtn);
    expect(appRoot).toHaveClass('dark');
  });

  test('filters cards when clicking a tag and restores all cards on tag bubble close', () => {
    const { container } = render(<App />);
    const expectedCount = srefsData.filter((item) => item.tags.includes('voxels')).length;
    expect(expectedCount).toBeGreaterThan(0);
    expect(expectedCount).toBeLessThan(srefsData.length);

    const tagEl = screen.getByText('voxels');
    fireEvent.click(tagEl);

    expect(container.querySelectorAll('.sref-card').length).toBe(expectedCount);
    const bubble = container.querySelector('.tag-bubble');
    expect(bubble).toBeInTheDocument();
    expect(bubble).toHaveTextContent('voxels');
    expect(writeTextMock).not.toHaveBeenCalled();

    fireEvent.click(bubble);
    expect(container.querySelector('.tag-bubble')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.sref-card').length).toBe(srefsData.length);
  });

  test('copies --sref code to clipboard when clicking a card', () => {
    const { container } = render(<App />);
    const firstCard = container.querySelector('.sref-card');
    const expectedText = ` --sref ${srefsData[0].sref}`;

    fireEvent.click(firstCard);

    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).toHaveBeenCalledWith(expectedText);
    expect(
      screen.getByText(`Copied "${expectedText}" to clipboard!`)
    ).toBeInTheDocument();
  });
});
