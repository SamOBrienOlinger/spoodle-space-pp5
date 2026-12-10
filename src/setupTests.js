// Component tests stub the API clients explicitly. Do not install a second,
// obsolete network mocking stack or permit real requests from Jest.
import "@testing-library/jest-dom";

beforeEach(() => {
  jest.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {
    throw new Error("Unmocked network request in component test");
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});
