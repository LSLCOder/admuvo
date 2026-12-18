export class Unauthorized extends Error {
  constructor(message = 'unauthorized') {
    super(message)
    this.name = 'Unauthorized'
  }
}

export class Forbidden extends Error {
  constructor(message = 'forbidden') {
    super(message)
    this.name = 'Forbidden'
  }
}
