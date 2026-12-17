import { describe, expect, it, vi } from 'vitest';

import { buildArgsParam, queryFromLocation, stringifyQuery } from '../../../router/utils.ts';
import { parseArgsParam } from '../preview-web/parseArgsParam.ts';
import { ArgsStore } from './ArgsStore.ts';

vi.mock('storybook/internal/client-logger');

const stringType = { type: { name: 'string' } };
const booleanType = { type: { name: 'boolean' } };

describe('ArgsStore', () => {
  describe('setInitial / get', () => {
    it('returns in a straightforward way', () => {
      const store = new ArgsStore();
      store.setInitial({ id: 'id', initialArgs: { foo: 'bar' } } as any);
      expect(store.get('id')).toEqual({ foo: 'bar' });
    });

    it('throws if you try to get non-existent', () => {
      const store = new ArgsStore();
      expect(() => store.get('id')).toThrow(/No args known/);
    });

    describe('on second call for same story', () => {
      describe('if initialArgs are unchanged', () => {
        it('does nothing if the args are untouched', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          const story = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;

          store.setInitial(story);
          expect(store.get(story.id)).toEqual({ a: '1', b: '1' });
        });

        it('retains any arg changes', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: false, c: 'unchanged' },
            argTypes: { a: stringType, b: booleanType, c: stringType },
          } as any;
          store.setInitial(previousStory);

          // NOTE: I'm not sure technically you should be allowed to set d here, but
          // let's make sure we behave sensibly if you do
          store.update('id', { a: 'update', b: true, d: 'update' });

          const story = {
            id: 'id',
            initialArgs: { a: '1', b: false, c: 'unchanged' },
            argTypes: { a: stringType, b: booleanType, c: stringType },
          } as any;

          store.setInitial(story);
          // In any case c is not retained.
          expect(store.get(story.id)).toEqual({ a: 'update', b: true, c: 'unchanged' });
        });
      });

      describe('when initialArgs change', () => {
        it('replaces old args with new if the args are untouched', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          const story = {
            id: 'id',
            initialArgs: { a: '1', c: '1' },
            argTypes: { a: stringType, c: stringType },
          } as any;

          store.setInitial(story);
          expect(store.get(story.id)).toEqual({ a: '1', c: '1' });
        });

        it('applies the same delta if the args are changed', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          // NOTE: I'm not sure technically you should be allowed to set c here
          store.update('id', { a: 'update', c: 'update' });

          const story = {
            id: 'id',
            initialArgs: { a: '2', d: '2' },
            argTypes: { a: stringType, d: stringType },
          } as any;

          store.setInitial(story);
          // In any case c is not retained.
          expect(store.get(story.id)).toEqual({ a: 'update', d: '2' });
        });
      });
    });
  });

  describe('update', () => {
    it('overrides on a per-key basis', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      store.update('id', { foo: 'bar' });
      expect(store.get('id')).toEqual({ foo: 'bar' });

      store.update('id', { baz: 'bing' });
      expect(store.get('id')).toEqual({ foo: 'bar', baz: 'bing' });
    });

    it('does not merge objects', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      store.update('id', { obj: { foo: 'bar' } });
      expect(store.get('id')).toEqual({ obj: { foo: 'bar' } });

      store.update('id', { obj: { baz: 'bing' } });
      expect(store.get('id')).toEqual({ obj: { baz: 'bing' } });
    });

    it('does not set keys to undefined, it simply unsets them', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { foo: 'bar' } } as any);

      store.update('id', { foo: undefined });
      expect('foo' in store.get('id')).toBe(false);
    });
  });

  describe('updateFromPersisted', () => {
    it('ensures the types of args are correct', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      const story = {
        id: 'id',
        argTypes: { a: stringType },
      } as any;
      store.updateFromPersisted(story, { a: 'str' });
      expect(store.get('id')).toEqual({ a: 'str' });

      store.updateFromPersisted(story, { a: 42 });
      expect(store.get('id')).toEqual({ a: '42' });
    });

    it('merges objects and sparse arrays', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { a: { foo: 'bar' }, b: ['1', '2', '3'] } } as any);

      const story = {
        id: 'id',
        argTypes: {
          a: { type: { name: 'object', value: { name: 'string' } } },
          b: { type: { name: 'array', value: { name: 'string' } } },
        },
      } as any;
      store.updateFromPersisted(story, { a: { baz: 'bing' } });
      expect(store.get('id')).toEqual({
        a: { foo: 'bar', baz: 'bing' },
        b: ['1', '2', '3'],
      });

      store.updateFromPersisted(story, { b: [, , '4'] });
      expect(store.get('id')).toEqual({
        a: { foo: 'bar', baz: 'bing' },
        b: ['1', '2', '4'],
      });
    });

    it('checks args are allowed options', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      const story = {
        id: 'id',
        argTypes: { a: { type: { name: 'string' }, options: ['a', 'b'] } },
      } as any;
      store.updateFromPersisted(story, { a: 'random' });
      expect(store.get('id')).toEqual({});

      store.updateFromPersisted(story, { a: 'a' });
      expect(store.get('id')).toEqual({ a: 'a' });
    });

    it('keeps numeric strings of args parsed from the URL', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { code: 'abc', month: '01', count: 1 } } as any);

      const story = {
        id: 'id',
        argTypes: {
          code: stringType,
          month: { type: { name: 'string' }, options: ['01', '02', '03'] },
          count: { type: { name: 'number' } },
        },
      } as any;
      store.updateFromPersisted(story, parseArgsParam('code:007;month:03;count:1.50'));
      expect(store.get('id')).toEqual({ code: '007', month: '03', count: 1.5 });
    });

    describe('dotted argTypes', () => {
      const objectType = { type: { name: 'object', value: {} } };
      const numberType = { type: { name: 'number' } };
      const restore = (argTypes: any, param: string, initialArgs: any = {}) => {
        const store = new ArgsStore();
        const story = { id: 'id', initialArgs, argTypes } as any;
        store.setInitial(story);
        store.updateFromPersisted(story, parseArgsParam(param));
        return store.get('id');
      };

      it.each([
        ['a dotted arg', { 'a.b': stringType }, {}, { 'a.b': 'val' }, 'a.b:val'],
        ['a deeply dotted arg', { 'a.b.c': stringType }, {}, { 'a.b.c': 'val' }, 'a.b.c:val'],
        [
          'an object in a dotted arg',
          { 'a.b': objectType },
          {},
          { 'a.b': { c: 'val' } },
          'a.b.c:val',
        ],
        [
          'dotted args with the same prefix',
          { 'a.b': numberType, 'a.c': booleanType },
          {},
          { 'a.b': 2, 'a.c': true },
          'a.b:2;a.c:!true',
        ],
        [
          'a field of an object arg that a dotted argType describes',
          { a: objectType, 'a.b': stringType },
          { a: { b: 'one' } },
          { a: { b: 'two' } },
          'a.b:two',
        ],
        [
          'a field described by a dotted argType with options',
          { a: objectType, 'a.b': { ...stringType, options: ['p'] } },
          { a: { b: 'one' } },
          { a: { b: 'two' } },
          'a.b:two',
        ],
        [
          'a dotted arg with an initial value and a hidden parent',
          { a: { table: { disable: true } }, 'a.b': stringType },
          { a: { b: 'one' }, 'a.b': 'one' },
          { a: { b: 'one' }, 'a.b': 'two' },
          'a.b:two',
        ],
        [
          'a deeply dotted arg with an initial value and a hidden parent',
          { a: { table: { disable: true } }, 'a.b.c': stringType },
          { a: { b: { c: 'one' } }, 'a.b.c': 'one' },
          { a: { b: { c: 'one' } }, 'a.b.c': 'two' },
          'a.b.c:two',
        ],
      ])('round-trips %s', (_, argTypes, initialArgs, args, expectedParam) => {
        const param = buildArgsParam(initialArgs, args, { argTypes });
        const query = queryFromLocation({ search: stringifyQuery({ args: param }) });
        expect(param).toBe(expectedParam);
        expect(restore(argTypes, query.args, initialArgs)).toEqual(args);
      });

      it.each([
        [
          'an object parent',
          { a: objectType, 'a.b': stringType },
          { a: { b: 'one' }, 'a.b': 'one' },
          { a: { b: 'x' }, 'a.b': 'y' },
          'a.b:x',
        ],
        [
          'a scalar parent',
          { a: stringType, 'a.b': stringType },
          { a: 'i', 'a.b': 'i' },
          { a: 'x', 'a.b': 'y' },
          'a:x',
        ],
        [
          'a scalar parent declared after it',
          { 'a.b': stringType, a: stringType },
          { 'a.b': 'i', a: 'i' },
          { 'a.b': 'y', a: 'x' },
          'a:x',
        ],
        [
          'a parent with an argType and no value',
          { a: stringType, 'a.b': stringType },
          {},
          { 'a.b': 'y' },
          '',
        ],
        [
          'a parent with a value and no argType',
          { 'a.b': stringType },
          { a: 'i' },
          { a: 'i', 'a.b': 'y' },
          '',
        ],
        ['a dotted parent', { 'a.b': stringType, 'a.b.c': stringType }, {}, { 'a.b.c': 'y' }, ''],
      ])(
        'leaves a dotted arg with %s out of the URL',
        (_, argTypes, initialArgs, args, expected) => {
          expect(buildArgsParam(initialArgs, args, { argTypes })).toBe(expected);
        }
      );

      it('reads a dotted path as a field when the parent has an argType and no value', () => {
        expect(restore({ a: objectType, 'a.b': stringType }, 'a.b:val')).toEqual({
          a: { b: 'val' },
        });
      });

      it('reads a dotted path as a field when the parent is hidden and the dotted arg has no initial value', () => {
        const argTypes = { a: { ...objectType, table: { disable: true } }, 'a.b': stringType };
        expect(restore(argTypes, 'a.b:two', { a: { b: 'one' } })).toEqual({ a: { b: 'two' } });
      });

      it.each([
        ['string', stringType, 'Alice'],
        ['number', numberType, 1],
        ['boolean', booleanType, true],
      ])('keeps the value of a %s dotted arg when the path goes deeper', (_, argType, value) => {
        expect(restore({ 'a.b': argType }, 'a.b.c:y', { 'a.b': value })).toEqual({ 'a.b': value });
      });

      it('checks the value against the options of the dotted argType', () => {
        const argTypes = { 'a.b': { ...stringType, options: ['x', 'y'] } };
        expect(restore(argTypes, 'a.b:x')).toEqual({ 'a.b': 'x' });
        expect(restore(argTypes, 'a.b:z')).toEqual({});
      });
    });

    // Server docgen keeps `argTypes` annotation-only, so a plain `args` entry arrives here without
    // a type and would be dropped rather than applied.
    describe('with docgenServer', () => {
      it('types args from their initial value when the story declares no argTypes', () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const store = new ArgsStore();
        const story = { id: 'id', initialArgs: { a: 'Button', b: 1 }, argTypes: {} } as any;
        store.setInitial(story);

        store.updateFromPersisted(story, { a: 'Hello world', b: '42' });
        expect(store.get('id')).toEqual({ a: 'Hello world', b: 42 });
      });
    });
  });
});
