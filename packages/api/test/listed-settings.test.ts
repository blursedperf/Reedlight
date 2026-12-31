import { describe, expect, it } from 'vitest';
import { settingText, stepNumber } from '../src/listed-settings';

const number = (value: number, step = 50) => ({ kind: 'number' as const, value, min: 100, max: 1000, step });

describe('settings in the search', () => {
	it('a slider steps one step and stops at its ends', () => {
		expect(stepNumber(number(300), 1)).toBe(350);
		expect(stepNumber(number(120), -1)).toBe(100);
		expect(stepNumber(number(1000), 1)).toBe(1000);
		expect(stepNumber({ kind: 'number', value: 0.7, min: 0, max: 1, step: 0.1 }, 1)).toBe(0.8);
	});
	it('says what a setting is set to', () => {
		expect(settingText({ kind: 'switch', value: true })).toBe('On');
		expect(settingText({ kind: 'choice', value: 'b', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'Bee' }] })).toBe('Bee');
		expect(settingText(number(250))).toBe('250');
	});
});
