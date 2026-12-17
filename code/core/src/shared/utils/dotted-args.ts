// `a.b` can mean the arg `a.b` or the field `b` of the arg `a`, so it names an arg only if no `a` exists
export const isUnambiguousDottedKey = (
  key: string,
  ...sources: (object | undefined)[]
): boolean => {
  const parts = key.split('.');
  return (
    parts.length > 1 &&
    parts.slice(1).every((_, index) => {
      const prefix = parts.slice(0, index + 1).join('.');
      return !sources.some((source) => source && Object.hasOwn(source, prefix));
    })
  );
};
