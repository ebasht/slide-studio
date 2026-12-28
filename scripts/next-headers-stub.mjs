export async function headers() {
  return new Headers();
}

export async function cookies() {
  const jar = new Map();
  return {
    get(name) {
      const value = jar.get(name);
      return value == null ? undefined : { name, value };
    },
    set(name, value) {
      jar.set(name, typeof value === "string" ? value : value?.value);
    },
  };
}
