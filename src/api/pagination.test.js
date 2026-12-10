import { firstPartyPagePath } from "./pagination";

const site = "https://spoodlespace.socialfabricsoftware.com";
test("DRF absolute pagination uses the first-party API proxy", () => {
  expect(firstPartyPagePath("https://spoodlespace.herokuapp.com/posts/?page=2&search=dog", site))
    .toBe("posts/?page=2&search=dog");
  expect(firstPartyPagePath("http://spoodlespace.herokuapp.com/posts/?page=2", site))
    .toBe("posts/?page=2");
  expect(firstPartyPagePath(site + "/api/posts/?page=2", site)).toBe("posts/?page=2");
  expect(firstPartyPagePath("posts/?page=2", site)).toBe("posts/?page=2");
  expect(firstPartyPagePath(null, site)).toBeNull();
});
test("unexpected hosts and non-API same-origin links are rejected", () => {
  expect(() => firstPartyPagePath("https://other.example/posts/?page=2", site)).toThrow();
  expect(() => firstPartyPagePath(site + "/signin", site)).toThrow();
});
