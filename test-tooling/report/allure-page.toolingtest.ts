import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBackButton, BACK_BUTTON_ID, TEST_ROUTE } from './allure-page';

const PAGE = '<!DOCTYPE html><html><head><title>r</title></head><body><div id="app"></div><script src="app.js"></script></body></html>';

test('Allure page - The back button is added once, before </body>', () => {
  const html = addBackButton(PAGE);

  assert.equal(html.split(`id="${BACK_BUTTON_ID}"`).length, 1, 'the button is created by the script, not in the markup');
  assert.equal(html.split(BACK_BUTTON_ID).length - 1 >= 1, true);
  assert.ok(html.indexOf('<script src="app.js">') < html.indexOf(BACK_BUTTON_ID), 'after Allure\'s own app');
  assert.ok(html.trimEnd().endsWith('</body></html>'));
  assert.equal(addBackButton(html), html, 'adding it twice changes nothing');
});

test('Allure page - A page without </body> is refused', () => {
  assert.throws(() => addBackButton('<html><head></head>'), /no <\/body>/);
});

test('Allure page - The button shows on a test and its tabs, not on the lists', () => {
  const route = new RegExp(TEST_ROUTE);

  assert.ok(route.test('#2c0f9c09a3a6494d0339ce8fcebf66c6'));
  assert.ok(route.test('#2c0f9c09a3a6494d0339ce8fcebf66c6/history'));
  assert.ok(!route.test('#results'));
  assert.ok(!route.test(''));
  assert.ok(!route.test('#categories'));
});
