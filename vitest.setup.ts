import "@testing-library/jest-dom/vitest";

// jsdom has no layout, so it leaves this out. (Some suites here run in the node environment.)
if (typeof Element !== "undefined") Element.prototype.scrollIntoView ??= () => undefined;
