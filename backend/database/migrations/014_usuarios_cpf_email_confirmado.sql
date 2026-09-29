ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS cpf varchar(20),
  ADD COLUMN IF NOT EXISTS email_confirmado boolean NOT NULL DEFAULT false;
