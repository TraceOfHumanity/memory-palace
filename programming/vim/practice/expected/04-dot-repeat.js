function task01() {
  let data = load();
  data = normalize(data);
  return validate(data);
}

function task02() {
  setColor("blue");
  setBorder("blue");
  setText("blue");
}

function task03() {
  log(a, true);
  log(b, true);
  log(c, true);
}

function task04() {
  return 42;
}

function task05() {
  return [value];
}

function task06() {
  const login = getUserName();
  console.log(login);
  return login;
}
