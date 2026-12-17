type Source = Record<string, any> | undefined;

// `a.b` can mean the arg `a.b` or the field `b` of the arg `a`. It names an arg if no `a` exists,
// or if it has its own initial value and `a` is hidden, as with args flattened by an addon.
export const isUnambiguousDottedKey = (
  key: string,
  argTypes: Source,
  initialArgs: Source,
  args?: Source
): boolean => {
  const parts = key.split('.');
  const isFlattened = (prefix: string) =>
    argTypes?.[prefix]?.table?.disable === true &&
    Object.hasOwn(argTypes, key) &&
    Object.hasOwn(initialArgs ?? {}, key);

  return (
    parts.length > 1 &&
    parts.slice(1).every((_, index) => {
      const prefix = parts.slice(0, index + 1).join('.');
      return (
        isFlattened(prefix) ||
        ![argTypes, initialArgs, args].some((source) => source && Object.hasOwn(source, prefix))
      );
    })
  );
};
