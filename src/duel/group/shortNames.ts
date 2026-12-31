/** Two letters for each name, all different, for where there is no room for more. */
export function shortNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const [first, ...rest] = name;
    const secondWord = name.split(' ')[1];
    const choices = [first + (secondWord?.[0] ?? rest[0]), first + rest.at(-1)];
    for (let i = 2; i <= names.length + 1; i++) choices.push(first + i);
    const short = choices.map((each) => each.toUpperCase()).find((each) => !taken.has(each)) ?? '';
    taken.add(short);
    return short;
  });
}
