// JSON response helper used by the chat and effects HTTP modules. Each module
// keeps its own CORS headers; only the write/end sequence is shared.
export function createResponder(cors) {
  return function respond(response, status, body) {
    response.writeHead(status, {
      ...cors,
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify(body));
  };
}
