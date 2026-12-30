const url = new URLSearchParams(location.search).get("url");
document.querySelector("#retry").href = url;
addEventListener("online", () => location.assign(url));
