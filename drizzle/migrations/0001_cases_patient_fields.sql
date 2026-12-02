ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS patient_age integer CHECK (patient_age IS NULL OR (patient_age >= 0 AND patient_age <= 120));
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS patient_sex text CHECK (patient_sex IS NULL OR patient_sex IN ('w','m'));
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS follow_contact boolean;