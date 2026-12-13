import type { Entry, HasDuplicates, TypeError } from "./types";

export function entries<T extends object>(obj: T): Entry<T>[] {
  return Object.entries(obj) as Entry<T>[];
}

export function fromEntries<K extends PropertyKey, T extends readonly [K, any]>(
  entries: T[],
): Record<T[0], T[1]> {
  return Object.fromEntries(entries) as Record<T[0], T[1]>;
}

/**
 * Creates a function that enforces exhaustive and unique
 * enumeration of all members of a union type.
 * @returns A function that accepts a tuple containing each
 * member of T exactly once, in any order.
 * @example
 * type Status = "pending" | "ready";
 * const allStatus = allOf<Status>()(["pending", "ready"]);
 */
export const allOf =
  <T>() =>
  <const U extends readonly [T, ...T[]]>(
    values: U &
      ([T] extends [U[number]]
        ? unknown
        : TypeError<"Array must contain all possible values">) &
      (HasDuplicates<U> extends false
        ? unknown
        : TypeError<"Array must not contain duplicates">),
  ) =>
    values;
