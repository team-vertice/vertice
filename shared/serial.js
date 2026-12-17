// Serializes asynchronous work in modules that write a JSON file or a catalog:
// the next task waits for the previous one, and a failed task does not poison
// the queue for the next caller.
export function createSerial() {
  let queue = Promise.resolve();
  return (task) => {
    const result = queue.then(task, task);
    queue = result.catch(() => {});
    return result;
  };
}
