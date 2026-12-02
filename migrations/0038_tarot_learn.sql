-- Ticket 90: "Learn the cards". How well the person knows each card, for spaced review: box 1 (new or missed) to 5 (known well), and the
-- IST day it is next due. Their own progress only; removed with the tarot account.
CREATE TABLE tarot_learn (
  conversation_id INTEGER NOT NULL,
  card_id TEXT NOT NULL,
  box INTEGER NOT NULL,
  due TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (conversation_id, card_id)
);
