// Walks through the first-run screen: rejects a meaningless address, an empty field, a site
// that is not Vértice and an address where nobody is — and only then accept the real one.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const field = document.querySelector("#address");
  const error = document.querySelector("#error");
  const connect = document.querySelector("#connect");

  // Each attempt talks to the network and disables the button meanwhile;
  // clicking on top of it would do nothing.
  const tryAddress = async (value, attempts = 100) => {
    for (let i = 0; i < 40 && connect.disabled; i += 1) await wait(250);
    error.textContent = "";
    field.value = value;
    connect.click();
    for (let i = 0; i < attempts; i += 1) {
      if (error.textContent) return error.textContent;
      await wait(250);
    }
    return "";
  };

  const rejectedInvalid = await tryAddress("does not even look like an address", 20);
  const rejectedEmpty = await tryAddress("", 20);
  const rejectedImpostor = await tryAddress(window.VERTICE_IMPOSTOR || "http://localhost:8412");
  const rejectedDeadAddress = await tryAddress("http://localhost:9");
  const screenStayedOpen = Boolean(document.querySelector("#connect"));

  for (let i = 0; i < 40 && connect.disabled; i += 1) await wait(250);
  const submitted = window.VERTICE_SETUP_URL;
  field.value = submitted;
  // The click destroys this window, and with it this script's promise: that is why
  // the report goes out first and the click is left for the next tick.
  setTimeout(() => connect.click(), 300);
  return {
    rejectedInvalid: Boolean(rejectedInvalid),
    rejectedEmpty: Boolean(rejectedEmpty),
    rejectedImpostor,
    rejectedDeadAddress,
    screenStayedOpen,
    submitted,
  };
})();
