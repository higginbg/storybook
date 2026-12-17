import type { ArgTypes, InputType, PreparedStory, SBType } from 'storybook/internal/types';
import type { Args, StoryId } from 'storybook/internal/types';

import { isPlainObject } from 'es-toolkit/predicate';

import { isUnambiguousDottedKey } from '../../../shared/utils/dotted-args.ts';
import { DEEPLY_EQUAL, combineArgs, deepDiff, mapArgsToTypes, validateOptions } from './args.ts';
import { inferArgTypes } from './inferArgTypes.ts';

function deleteUndefined(obj: Record<string, any>) {
  Object.keys(obj).forEach((key) => obj[key] === undefined && delete obj[key]);
  return obj;
}

/**
 * Both validation passes below drop args they have no `argType` for, so every arg needs one.
 *
 * `prepareStory` skips the inference pass under server docgen to keep `argTypes` annotation-only
 * for `mergeServiceArgTypes`, which leaves plain `args` without a type. Inferring here restores the
 * types those passes need without putting them back on the story.
 */
const argTypesForValidation = (story: PreparedStory<any>): ArgTypes =>
  globalThis.FEATURES?.docgenServer
    ? inferArgTypes({
        id: story.id,
        argTypes: story.argTypes,
        initialArgs: story.initialArgs,
      })
    : story.argTypes;

const takePath = (
  args: Args,
  [key, ...rest]: string[]
): { value: unknown; remaining: Args } | undefined => {
  if (!Object.hasOwn(args, key)) {
    return undefined;
  }

  const { [key]: value, ...siblings } = args;
  if (rest.length === 0) {
    return { value, remaining: siblings };
  }

  const taken = isPlainObject(value) ? takePath(value, rest) : undefined;
  if (!taken) {
    return undefined;
  }

  const isEmpty = Object.keys(taken.remaining).length === 0;
  return {
    value: taken.value,
    remaining: isEmpty ? siblings : { ...siblings, [key]: taken.remaining },
  };
};

const canHold = (argType: InputType, value: unknown) =>
  !isPlainObject(value) || !argType.type || (argType.type as SBType).name === 'object';

// The URL parser reads `a.b:value` as `{ a: { b: 'value' } }`
const restoreDottedArgs = (persisted: Args, argTypes: ArgTypes, initialArgs: Args): Args => {
  let remaining = persisted;
  const restored: Args = {};
  for (const key of Object.keys(argTypes)) {
    const taken = isUnambiguousDottedKey(key, argTypes, initialArgs)
      ? takePath(remaining, key.split('.'))
      : undefined;
    if (taken && canHold(argTypes[key], taken.value)) {
      remaining = taken.remaining;
      restored[key] = taken.value;
    }
  }

  return { ...remaining, ...restored };
};

export class ArgsStore {
  initialArgsByStoryId: Record<StoryId, Args> = {};

  argsByStoryId: Record<StoryId, Args> = {};

  get(storyId: StoryId): Args {
    if (!(storyId in this.argsByStoryId)) {
      throw new Error(`No args known for ${storyId} -- has it been rendered yet?`);
    }

    return this.argsByStoryId[storyId];
  }

  setInitial(story: PreparedStory<any>) {
    if (!this.initialArgsByStoryId[story.id]) {
      this.initialArgsByStoryId[story.id] = story.initialArgs;
      this.argsByStoryId[story.id] = story.initialArgs;
    } else if (this.initialArgsByStoryId[story.id] !== story.initialArgs) {
      // When we get a new version of a story (with new initialArgs), we re-apply the same diff
      // that we had previously applied to the old version of the story
      const delta = deepDiff(this.initialArgsByStoryId[story.id], this.argsByStoryId[story.id]);
      this.initialArgsByStoryId[story.id] = story.initialArgs;
      this.argsByStoryId[story.id] = story.initialArgs;
      if (delta !== DEEPLY_EQUAL) {
        this.updateFromDelta(story, delta);
      }
    }
  }

  updateFromDelta(story: PreparedStory<any>, delta: Args) {
    // Use the argType to ensure we setting a type with defined options to something outside of that
    const validatedDelta = validateOptions(delta, argTypesForValidation(story));

    // NOTE: we use `combineArgs` here rather than `combineParameters` because changes to arg
    // array values are persisted in the URL as sparse arrays, and we have to take that into
    // account when overriding the initialArgs (e.g. we patch [,'changed'] over ['initial', 'val'])
    this.argsByStoryId[story.id] = combineArgs(this.argsByStoryId[story.id], validatedDelta);
  }

  updateFromPersisted(story: PreparedStory<any>, persisted: Args) {
    // Use the argType to ensure we aren't persisting the wrong type of value to the type.
    // For instance you could try and set a string-valued arg to a number by changing the URL
    const argTypes = argTypesForValidation(story);
    const mappedPersisted = mapArgsToTypes(
      restoreDottedArgs(persisted, argTypes, story.initialArgs),
      argTypes
    );

    return this.updateFromDelta(story, mappedPersisted);
  }

  update(storyId: StoryId, argsUpdate: Partial<Args>) {
    if (!(storyId in this.argsByStoryId)) {
      throw new Error(`No args known for ${storyId} -- has it been rendered yet?`);
    }

    this.argsByStoryId[storyId] = deleteUndefined({
      ...this.argsByStoryId[storyId],
      ...argsUpdate,
    });
  }
}
