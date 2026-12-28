-- CommentRadar: public contact finder + lead contact panel.
-- seller_profile_url: public Fiverr profile link for the seller (bot sync field sellerProfileUrl).
-- contacts.signal_id: links a saved public business contact to the lead it was found for.
ALTER TABLE signals ADD COLUMN seller_profile_url TEXT;
ALTER TABLE contacts ADD COLUMN signal_id TEXT;
CREATE INDEX IF NOT EXISTS idx_contacts_signal ON contacts(signal_id);
CREATE INDEX IF NOT EXISTS idx_contacts_domain ON contacts(domain, opted_out);
-- Backfill public profile links from usernames already in the data (buyer urls already seeded).
UPDATE signals SET buyer_profile_url='https://www.fiverr.com/'||buyer_name
 WHERE (buyer_profile_url IS NULL OR buyer_profile_url='') AND buyer_name NOT LIKE '% %';
UPDATE signals SET seller_profile_url='https://www.fiverr.com/'||replace(seller_name,'@','')
 WHERE (seller_profile_url IS NULL OR seller_profile_url='') AND seller_name IS NOT NULL AND seller_name NOT LIKE '% %';
