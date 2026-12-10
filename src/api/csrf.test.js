import { createCsrfInterceptor } from "./csrf";

const config = (method, url = "/posts/") => ({ method, url, baseURL: "/api/", headers: {} });

test("safe requests do not fetch or attach a CSRF token", async () => {
  const fetchToken = jest.fn();
  const request = config("get");
  expect(await createCsrfInterceptor(fetchToken)(request)).toBe(request);
  expect(fetchToken).not.toHaveBeenCalled();
});

test("unsafe requests attach the current token without retaining it after the request", async () => {
  const fetchToken = jest.fn()
    .mockResolvedValueOnce({data:{csrfToken:"first"}})
    .mockResolvedValueOnce({data:{csrfToken:"rotated"}});
  const intercept = createCsrfInterceptor(fetchToken);
  expect((await intercept(config("post"))).headers["X-CSRFToken"]).toBe("first");
  expect((await intercept(config("delete"))).headers["X-CSRFToken"]).toBe("rotated");
});

test("concurrent writes share token bootstrap", async () => {
  const fetchToken = jest.fn().mockResolvedValue({data:{csrfToken:"shared"}});
  const intercept = createCsrfInterceptor(fetchToken);
  const responses = await Promise.all([intercept(config("post")),intercept(config("patch"))]);
  expect(fetchToken).toHaveBeenCalledTimes(1);
  expect(responses.map(r=>r.headers["X-CSRFToken"])).toEqual(["shared","shared"]);
});

test("external destinations, API path escape and missing token fail closed", async () => {
  const fetchToken = jest.fn().mockResolvedValue({data:{}});
  const intercept = createCsrfInterceptor(fetchToken);
  for (const url of ["https://unrelated.example/", "//unrelated.example/", "/../outside", "/a b"]) {
    await expect(intercept(config("post",url))).rejects.toThrow("Unsafe API request destination");
  }
  expect(fetchToken).not.toHaveBeenCalled();
  await expect(intercept(config("post"))).rejects.toThrow("CSRF token was not available");
});
