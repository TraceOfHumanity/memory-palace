function task01() {
  emit("start", Date.now());
  emit("stop", Date.now());
  emit("pause", Date.now());
}

function task02() {
  register(1);
  register(2);
  register(3);
  register(4);
}

function task03(user) {
  const name = user.get("name");
  const email = user.get("email");
  const phone = user.get("phone");
}

function task04() {
  this.check(a);
  run(b);
  this.check(c);
  run(d);
  this.check(e);
}
