import {
  createRovingFocus,
  definePrimitive,
  selects,
  spatialMove,
} from "@ui-sdk/core";

import { createParts } from "@ui-sdk/react/primitive";

type ResponsiveGridState = {
  focused: string | null;
};

type ResponsiveGridCellProps = {
  value: string;
};

const responsiveGrid = definePrimitive({
  name: "responsive-grid",

  state: (): ResponsiveGridState => ({
    focused: null,
  }),

  api: (ctx) => ({
    roving: createRovingFocus<ResponsiveGridState, ResponsiveGridCellProps>(ctx, {
      key: "focused",
      slot: "cell",
      move: spatialMove(),
    }),
  }),

  slots: (slot) => ({
    root: slot({
      attrs: () => ({
        role: "group",
      }),
    }),

    cell: slot<ResponsiveGridCellProps>({
      props: {
        value: "string",
      },

      selects: selects({
        focused: ({ key }) => [key, null],
      }),

      attrs: (state, part) => ({
        tabindex: part.api.roving.tabIndex(state, part),
      }),

      on: {
        keydown: (event, { el, api }) =>
          api.roving.keydown(event, el!),
      },

      bind: (el, part) =>
        part.api.roving.bind(el, part),
    }),
  }),
});

const parts = createParts(responsiveGrid, {
  cell: "div",
  root: "div",
});

export const ResponsiveGrid = parts.Root;
export const ResponsiveGridCell = parts.Cell;