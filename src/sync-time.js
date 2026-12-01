export async function syncDeviceTime(selected, { timeoutMs = 10000, retryMs = 1000 } = {}) {
  await selected.open({ baudRate: 115200 });
  let reader, writer, timer, interval;
  let pending = Promise.resolve();
  try {
    await selected.setSignals({ dataTerminalReady: false, requestToSend: false });
    reader = selected.readable.getReader();
    writer = selected.writable.getWriter();
    let response = "";
    let writing = false;
    let writeError;
    const send = () => {
      if (writing) return;
      writing = true;
      pending = (async () => {
        try { await writer.write(new TextEncoder().encode(`TIME ${Math.floor(Date.now() / 1000)}\n`)); }
        catch (error) { writeError = error; await reader.cancel(); }
        finally { writing = false; }
      })();
    };
    timer = setTimeout(() => reader.cancel(), timeoutMs);
    interval = setInterval(send, retryMs);
    send();
    while (!response.includes("TIME OK")) {
      const { value, done } = await reader.read();
      if (writeError) throw writeError;
      if (done) throw new Error("The device did not acknowledge the time. Connect the serial console and select Set device time.");
      response = (response + new TextDecoder().decode(value, { stream: true })).slice(-1024);
    }
  } finally {
    clearTimeout(timer);
    clearInterval(interval);
    if (writer) await pending;
    if (reader) { await reader.cancel(); reader.releaseLock(); }
    if (writer) writer.releaseLock();
    await selected.close();
  }
}
