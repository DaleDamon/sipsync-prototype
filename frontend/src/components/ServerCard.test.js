import React from 'react';
import { render, screen } from '@testing-library/react';
import ServerCard from './ServerCard';

jest.mock('../hooks/useEventTracker', () => ({ useEventTracker: () => ({ trackEvent: jest.fn() }) }));

const show = (wine) => render(<ServerCard wine={{ wineId: '1', type: 'red', price: 90, ...wine }} onClose={() => {}} />);

test('shows how to say the winery, grape and place', () => {
  show({ producer: 'Gaja', varietal: 'Nebbiolo', region: 'Barbaresco, Italy' });
  expect(screen.getByText('Say it')).toBeInTheDocument();
  expect(screen.getByText('GAH-yah')).toBeInTheDocument();
  expect(screen.getByText('neb-bee-OH-loh')).toBeInTheDocument();
});

test('leaves the line off when no name on the wine is listed', () => {
  show({ producer: 'Silver Oak', varietal: 'Red Blend', region: 'California' });
  expect(screen.queryByText('Say it')).not.toBeInTheDocument();
});
