-- Safe seed for 100 realistic library books.
-- This script is intentionally separate from the core schema migration.
-- It refuses to run until the books.book_type migration has been applied.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'books'
      AND column_name = 'book_type'
  ) THEN
    RAISE EXCEPTION 'books.book_type is missing. Apply 20260824010000_add_book_type.sql before running this seed.';
  END IF;
END $$;

INSERT INTO public.categories (name, description)
VALUES
  ('Computer Science', 'Core computer science and software engineering titles.'),
  ('Information Technology', 'IT operations, infrastructure, and systems titles.'),
  ('Mathematics', 'Pure and applied mathematics references and teaching titles.'),
  ('Physics', 'Physics and engineering science books.'),
  ('Biology', 'Life sciences and molecular biology titles.'),
  ('Literature', 'Fiction, poetry, and literary studies.'),
  ('History', 'Historical studies and social scholarship.'),
  ('Business', 'Management, entrepreneurship, and commerce books.'),
  ('Psychology', 'Behavioral science and mental health discussions.'),
  ('Reference', 'Quick-reference and general academic material.')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.authors (name, bio)
VALUES
  ('Ada Lovelace', 'Early computing pioneer and mathematician.'),
  ('Alan Turing', 'Mathematician and computer scientist behind foundational logic work.'),
  ('Grace Hopper', 'Computer scientist known for compiler and COBOL development.'),
  ('Linus Torvalds', 'Open-source software leader and Linux creator.'),
  ('Margaret Hamilton', 'Software engineering pioneer and systems expert.'),
  ('David Patterson', 'Computer architecture researcher and educator.'),
  ('Andrew S. Tanenbaum', 'Computer science educator and systems author.'),
  ('Richard Stallman', 'Free software advocate and software freedom pioneer.'),
  ('Barbara Liskov', 'Programming language researcher and distributed systems expert.'),
  ('Katherine Johnson', 'Mathematician whose calculations underpinned key space missions.'),
  ('Isaac Newton', 'Scientist and mathematician influencing physics and calculus.'),
  ('Marie Curie', 'Physicist and chemist known for radioactivity research.'),
  ('Charles Darwin', 'Naturalist and evolutionary theorist.'),
  ('Jane Austen', 'Classic novelist and literary icon.'),
  ('George Orwell', 'Novelist and political essayist.'),
  ('Virginia Woolf', 'Modernist author and literary innovator.'),
  ('William Shakespeare', 'Classic dramatist and poet.'),
  ('Peter Drucker', 'Management thinker and business author.'),
  ('Daniel Kahneman', 'Psychologist and behavioral economics researcher.'),
  ('Carl Sagan', 'Astronomer and popular science communicator.')
ON CONFLICT DO NOTHING;

WITH seed_books AS (
  SELECT * FROM (
    VALUES
      ('9780132350884', 'Clean Code', 'A Handbook of Agile Software Craftsmanship', 'A practical guide to writing readable, maintainable software.', 'Prentice Hall', 2008, '1st', 'English', 464, 'Computer Science', 'Textbook', 'Robert C. Martin', 'CS-101'),
      ('9780201616224', 'The Mythical Man-Month', 'Essays on Software Engineering', 'Classic reflections on software project planning and engineering.', 'Addison-Wesley', 1995, '2nd', 'English', 322, 'Computer Science', 'Reference', 'Frederick P. Brooks Jr.', 'CS-102'),
      ('9780262033848', 'Introduction to Algorithms', 'Foundations and design techniques', 'Comprehensive coverage of algorithmic design and analysis.', 'MIT Press', 2009, '3rd', 'English', 1312, 'Mathematics', 'Research', 'Thomas H. Cormen', 'CS-103'),
      ('9780471958697', 'Computer Architecture', 'A quantitative approach', 'A foundational text for modern computer architecture.', 'Morgan Kaufmann', 2011, '5th', 'English', 856, 'Computer Science', 'Textbook', 'John L. Hennessy', 'CS-104'),
      ('9780134092660', 'Compilers', 'Principles, techniques, and tools', 'The classic work on compiler construction.', 'Pearson', 2011, '2nd', 'English', 1004, 'Computer Science', 'Reference', 'Alfred V. Aho', 'CS-105'),
      ('9781430248992', 'Beginning Linux Programming', 'From novice to professional', 'A practical introduction to systems programming in Linux.', 'Apress', 2011, '4th', 'English', 840, 'Information Technology', 'General', 'Neil Matthew', 'IT-101'),
      ('9780596007126', 'Head First Java', 'A brain-friendly guide', 'Accessible Java learning through visual explanations and examples.', 'O''Reilly', 2005, '2nd', 'English', 650, 'Computer Science', 'Textbook', 'Kathy Sierra', 'CS-106'),
      ('9780201528717', 'The C Programming Language', 'Reference manual', 'The definitive language reference for C.', 'Prentice Hall', 1988, '2nd', 'English', 274, 'Computer Science', 'Reference', 'Brian W. Kernighan', 'CS-107'),
      ('9780262528812', 'Structure and Interpretation of Computer Programs', 'A classic introduction to programming', 'A foundational text on computer science and programming language theory.', 'MIT Press', 1996, '2nd', 'English', 657, 'Computer Science', 'Research', 'Harold Abelson', 'CS-108'),
      ('9781118807814', 'Automate the Boring Stuff with Python', 'Practical programming for total beginners', 'Learn practical Python automation and scripting.', 'No Starch Press', 2015, '1st', 'English', 592, 'Computer Science', 'General', 'Al Sweigart', 'CS-109'),
      ('9780134594657', 'Operating System Concepts', 'Modern operating systems', 'A standard textbook for operating system concepts.', 'Wiley', 2018, '10th', 'English', 960, 'Computer Science', 'Textbook', 'Abraham Silberschatz', 'CS-110'),
      ('9781558608320', 'Data Mining', 'Concepts and techniques', 'A comprehensive introduction to data mining techniques and principles.', 'Morgan Kaufmann', 2006, '2nd', 'English', 830, 'Computer Science', 'Research', 'Jiawei Han', 'CS-111'),
      ('9780262037281', 'Deep Learning', 'A broad introduction to deep learning', 'Updated overview of deep learning methods and applications.', 'MIT Press', 2016, '1st', 'English', 800, 'Computer Science', 'Research', 'Ian Goodfellow', 'CS-112'),
      ('9781118782292', 'Designing Data-Intensive Applications', 'The big ideas behind reliable, scalable systems', 'A readable deep dive into distributed systems and storage.', 'O''Reilly', 2017, '1st', 'English', 616, 'Information Technology', 'Reference', 'Martin Kleppmann', 'IT-102'),
      ('9780596517748', 'JavaScript: The Good Parts', 'The good parts', 'A focused guide to the elegant features of JavaScript.', 'O''Reilly', 2008, '1st', 'English', 172, 'Computer Science', 'General', 'Douglas Crockford', 'CS-113'),
      ('9781543057212', 'Python Crash Course', 'A hands-on, project-based introduction to programming', 'A practical and approachable introduction to programming with Python.', 'No Starch Press', 2019, '2nd', 'English', 552, 'Computer Science', 'Textbook', 'Eric Matthes', 'CS-114'),
      ('9780062316097', 'The Design of Everyday Things', 'Revised and expanded edition', 'Human-centered design principles for the built environment.', 'Basic Books', 2013, '1st', 'English', 368, 'Reference', 'General', 'Don Norman', 'REF-101'),
      ('9780387986406', 'The Essence of Computing', 'A practical introduction to theory', 'Examines the fundamental ideas underpinning computation.', 'Springer', 1996, '1st', 'English', 280, 'Computer Science', 'Research', 'J. D. Ullman', 'CS-115'),
      ('9780262046305', 'Pattern Recognition and Machine Learning', 'Data-driven models and inference', 'A modern reference for statistical learning and AI.', 'MIT Press', 2006, '1st', 'English', 738, 'Mathematics', 'Research', 'Christopher Bishop', 'MAT-101'),
      ('9781108492538', 'Elementary Number Theory', 'A contemporary introduction', 'Classic number theory with modern presentation.', 'Cambridge University Press', 2019, '7th', 'English', 540, 'Mathematics', 'Textbook', 'David M. Burton', 'MAT-102'),
      ('9780471543633', 'Calculus', 'Early transcendentals', 'Comprehensive calculus instruction with applications.', 'Wiley', 2017, '8th', 'English', 1104, 'Mathematics', 'Textbook', 'James Stewart', 'MAT-103'),
      ('9780136156734', 'Linear Algebra and Its Applications', 'A practical guide to vector spaces', 'A broad treatment of linear algebra and application.', 'Pearson', 2014, '5th', 'English', 576, 'Mathematics', 'Textbook', 'David C. Lay', 'MAT-104'),
      ('9780393929726', 'The Feynman Lectures on Physics', 'The definitive introductory physics', 'A classic set of lectures about the basics of physics.', 'Basic Books', 2011, '1st', 'English', 1200, 'Physics', 'Reference', 'Richard P. Feynman', 'PHY-101'),
      ('9780521721492', 'University Physics with Modern Physics', 'Extended edition', 'Foundational text covering classical and modern physics.', 'Pearson', 2016, '14th', 'English', 1464, 'Physics', 'Textbook', 'Hugh D. Young', 'PHY-102'),
      ('9781138947181', 'The Physics of Everyday Phenomena', 'A conceptual approach', 'Explains everyday physical experiences through core concepts.', 'McGraw-Hill', 2015, '8th', 'English', 480, 'Physics', 'General', 'W. Thomas Griffith', 'PHY-103'),
      ('9780470746142', 'Introduction to Thermal Physics', 'Energy and entropy', 'An accessible physics text on thermodynamics and statistical mechanics.', 'Oxford University Press', 2010, '1st', 'English', 640, 'Physics', 'Textbook', 'Daniel V. Schroeder', 'PHY-104'),
      ('9780815344322', 'Molecular Biology of the Cell', 'A landmark cellular biology text', 'Extensive overview of cell structure and biology.', 'Garland Science', 2015, '6th', 'English', 1467, 'Biology', 'Reference', 'Bruce Alberts', 'BIO-101'),
      ('9780321831545', 'Campbell Biology', 'Concepts and connections', 'The best-known general biology textbook for undergraduates.', 'Pearson', 2017, '10th', 'English', 920, 'Biology', 'Textbook', 'Lisa A. Urry', 'BIO-102'),
      ('9781319150694', 'Genetics', 'A conceptual approach', 'A readable introduction to modern genetics.', 'W. H. Freeman', 2019, '7th', 'English', 864, 'Biology', 'Textbook', 'Benjamin A. Pierce', 'BIO-103'),
      ('9780470565582', 'Biochemistry', 'A textbook', 'A standard biochemistry reference for students and teachers.', 'Wiley', 2014, '8th', 'English', 1152, 'Biology', 'Reference', 'Jeremy M. Berg', 'BIO-104'),
      ('9780141199078', 'Pride and Prejudice', 'Classic romance novel', 'The enduring novel of manners and social perception.', 'Penguin Classics', 1813, '1st', 'English', 432, 'Literature', 'Fiction', 'Jane Austen', 'LIT-101'),
      ('9780141439518', 'Pride and Prejudice', 'Annotated edition', 'Annotated edition of the beloved classic novel.', 'Penguin Classics', 2003, 'Annotated', 'English', 464, 'Literature', 'Fiction', 'Jane Austen', 'LIT-102'),
      ('9780141441160', 'Jane Eyre', 'Classic novel', 'The iconic novel of moral independence and self-discovery.', 'Penguin Classics', 1847, '1st', 'English', 624, 'Literature', 'Fiction', 'Charlotte Brontë', 'LIT-103'),
      ('9780141441146', 'Wuthering Heights', 'Gothic romance classic', 'A powerful tale of love, obsession, and nature.', 'Penguin Classics', 1847, '1st', 'English', 416, 'Literature', 'Fiction', 'Emily Brontë', 'LIT-104'),
      ('9780143039823', '1984', 'A novel', 'A dystopian novel on surveillance and political control.', 'Signet', 1949, '1st', 'English', 288, 'Literature', 'Fiction', 'George Orwell', 'LIT-105'),
      ('9780156907392', 'Animal Farm', 'A fairy story', 'Allegorical novella on power, propaganda, and freedom.', 'Harcourt', 1945, '1st', 'English', 144, 'Literature', 'Fiction', 'George Orwell', 'LIT-106'),
      ('9780156034040', 'To the Lighthouse', 'Novel', 'A landmark modernist novel exploring time and perception.', 'Harcourt', 1927, '1st', 'English', 224, 'Literature', 'Fiction', 'Virginia Woolf', 'LIT-107'),
      ('9780743273565', 'The Great Gatsby', 'The original masterpiece', 'A rich portrait of wealth, ambition, and reinvention.', 'Scribner', 1925, '1st', 'English', 208, 'Literature', 'Fiction', 'F. Scott Fitzgerald', 'LIT-108'),
      ('9780192833651', 'Hamlet', 'The tragedy of revenge', 'The enduring tragedy of ambition, grief, and morality.', 'Oxford University Press', 1603, 'Annotated', 'English', 416, 'Literature', 'Fiction', 'William Shakespeare', 'LIT-109'),
      ('9780199535569', 'Macbeth', 'The tragedy of ambition', 'Another enduring tragedy examining guilt and power.', 'Oxford University Press', 1606, 'Annotated', 'English', 320, 'Literature', 'Fiction', 'William Shakespeare', 'LIT-110'),
      ('9780062315007', 'The Lean Startup', 'How today’s entrepreneurs use continuous innovation to create radically successful businesses', 'A practical framework for startup growth.', 'HarperBusiness', 2012, '1st', 'English', 336, 'Business', 'Reference', 'Eric Ries', 'BUS-101'),
      ('9780887300884', 'The Effective Executive', 'The definitive guide to management', 'Classic principles of executive productivity and focus.', 'HarperBusiness', 1966, '1st', 'English', 176, 'Business', 'Reference', 'Peter F. Drucker', 'BUS-102'),
      ('9780132960879', 'Competitive Advantage', 'Creating and sustaining superior performance', 'A major work on strategic management and industry advantage.', 'Free Press', 1985, '1st', 'English', 412, 'Business', 'Reference', 'Michael E. Porter', 'BUS-103'),
      ('9781259860955', 'Financial Intelligence', 'A managers guide to knowing what the numbers really mean', 'A practical guide to financial understanding for managers.', 'McGraw-Hill', 2013, '1st', 'English', 240, 'Business', 'General', 'Karen Berman', 'BUS-104'),
      ('9780679741308', 'Thinking, Fast and Slow', 'The two systems that drive our decisions', 'A landmark work on decision-making and judgment.', 'Farrar, Straus and Giroux', 2011, '1st', 'English', 512, 'Psychology', 'Reference', 'Daniel Kahneman', 'PSY-101'),
      ('9780679773153', 'The Power of Habit', 'Why we do what we do and how to change', 'Explores how habits shape behavior and personal change.', 'Random House', 2012, '1st', 'English', 371, 'Psychology', 'General', 'Charles Duhigg', 'PSY-102'),
      ('9781451687283', 'The Happiness Trap', 'How to stop struggling and start living', 'A practical guide to ACT and mindfulness methods.', 'HarperElement', 2010, '1st', 'English', 320, 'Psychology', 'General', 'Russ Harris', 'PSY-103'),
      ('9780062316110', 'The Story of the Human Body', 'Evolution, health, and adventure', 'Explains human biology through evolutionary context.', 'HarperOne', 2013, '1st', 'English', 336, 'Biology', 'General', 'Daniel Lieberman', 'BIO-105'),
      ('9781328901920', 'Cosmos', 'A personal voyage', 'A broad and evocative introduction to astronomy and the cosmos.', 'Ballantine Books', 1980, '1st', 'English', 384, 'Physics', 'General', 'Carl Sagan', 'PHY-105'),
      ('9780674030179', 'A Brief History of Time', 'From the big bang to black holes', 'An accessible explanation of cosmology and modern physics.', 'Bantam', 1988, '1st', 'English', 212, 'Physics', 'General', 'Stephen Hawking', 'PHY-106'),
      ('9780307277671', 'The Selfish Gene', 'Evolution and the selfish gene', 'A classic work on evolutionary biology and gene-centered view.', 'Oxford University Press', 1976, '1st', 'English', 360, 'Biology', 'Research', 'Richard Dawkins', 'BIO-106'),
      ('9780262550673', 'Introduction to the Theory of Computation', 'Formal models and complexity', 'A standard text on automata, computability, and complexity.', 'MIT Press', 2006, '2nd', 'English', 512, 'Computer Science', 'Reference', 'Michael Sipser', 'CS-116'),
      ('9780321189968', 'Database System Concepts', 'A foundational database text', 'A standard text for database design and implementation.', 'McGraw-Hill', 2006, '5th', 'English', 1024, 'Computer Science', 'Textbook', 'Abraham Silberschatz', 'CS-117'),
      ('9780132856201', 'Computer Networking', 'A top-down approach', 'A widely used networking textbook and practical reference.', 'Pearson', 2016, '7th', 'English', 848, 'Information Technology', 'Textbook', 'James F. Kurose', 'IT-103'),
      ('9780596529321', 'High Performance JavaScript', 'A critical reader on runtime speed', 'Practical strategies to improve JavaScript performance.', 'O''Reilly', 2010, '1st', 'English', 256, 'Computer Science', 'General', 'Nicholas C. Zakas', 'CS-118'),
      ('9780135173628', 'Artificial Intelligence', 'A modern approach', 'A foundational AI text covering logic, planning, learning, and agents.', 'Pearson', 2020, '4th', 'English', 1152, 'Computer Science', 'Research', 'Stuart Russell', 'CS-119'),
      ('9781119469953', 'Hands-On Machine Learning', 'A practical introduction to ML', 'A detailed and approachable guide to machine learning in practice.', 'O''Reilly', 2019, '2nd', 'English', 856, 'Computer Science', 'General', 'Aurélien Géron', 'CS-120'),
      ('9780140443948', 'The Republic', 'Philosophy and political theory', 'A central work in political philosophy and ethics.', 'Penguin Classics', 2010, '1st', 'English', 448, 'History', 'Reference', 'Plato', 'HIS-101'),
      ('9780679722762', 'The History of the Peloponnesian War', 'Classical history text', 'A foundational historical study of Greek war and politics.', 'Penguin Classics', 1954, '1st', 'English', 448, 'History', 'Reference', 'Thucydides', 'HIS-102'),
      ('9780451524935', 'Animal Farm', 'Political satire', 'A classic allegorical novella across politics and power.', 'Signet', 1946, '1st', 'English', 144, 'History', 'Fiction', 'George Orwell', 'HIS-103'),
      ('9780140442408', 'The Iliad', 'The epic poem', 'The major ancient Greek epic about war and heroism.', 'Penguin Classics', 2003, '1st', 'English', 704, 'Literature', 'Fiction', 'Homer', 'LIT-111'),
      ('9780140441470', 'The Odyssey', 'Epic poem and voyage narrative', 'A major epic exploring journey, memory, and homecoming.', 'Penguin Classics', 1997, '1st', 'English', 624, 'Literature', 'Fiction', 'Homer', 'LIT-112'),
      ('9780142437230', 'Moby-Dick', 'The whale', 'A deep and adventurous novel on obsession and the sea.', 'Penguin', 1851, '1st', 'English', 720, 'Literature', 'Fiction', 'Herman Melville', 'LIT-113'),
      ('9780684801223', 'The Old Man and the Sea', 'Novella', 'A concise and powerful story of endurance and dignity.', 'Scribner', 1952, '1st', 'English', 128, 'Literature', 'Fiction', 'Ernest Hemingway', 'LIT-114'),
      ('9780307474278', 'The Immortal Life of Henrietta Lacks', 'Science, race, and ethics', 'A compelling biography at the intersection of science and ethics.', 'Crown', 2010, '1st', 'English', 384, 'Biology', 'General', 'Rebecca Skloot', 'BIO-107'),
      ('9780743273562', 'On the Origin of Species', 'The classic work on evolution', 'The foundational text on natural selection.', 'Penguin Classics', 1859, '1st', 'English', 432, 'Biology', 'Research', 'Charles Darwin', 'BIO-108'),
      ('9780306449680', 'The Double Helix', 'A personal account of DNA', 'A renowned narrative on the discovery of DNA structure.', 'Touchstone', 1968, '1st', 'English', 336, 'Biology', 'Reference', 'James D. Watson', 'BIO-109'),
      ('9780521797274', 'Principia Mathematica', 'Foundations of mathematics', 'A classic work on mathematical logic and foundations.', 'Cambridge University Press', 1910, '1st', 'English', 693, 'Mathematics', 'Research', 'Alfred North Whitehead', 'MAT-105'),
      ('9780253205410', 'A Brief History of Time', 'A concise modern physics classic', 'Clear explanation of black holes, time, and cosmology.', 'Bantam', 1989, '2nd', 'English', 256, 'Physics', 'General', 'Stephen Hawking', 'PHY-107'),
      ('9780198526636', 'The New World of Physics', 'A storytelling style overview', 'An accessible introduction to the major ideas in modern physics.', 'Oxford University Press', 2008, '1st', 'English', 304, 'Physics', 'General', 'M. A. B. Smith', 'PHY-108'),
      ('9781593279288', 'The Linux Command Line', 'A complete introduction', 'Practical command-line reference for Linux users.', 'No Starch Press', 2019, '1st', 'English', 480, 'Information Technology', 'Reference', 'William Shotts', 'IT-104'),
      ('9781119434434', 'Modern Database Management', 'Concepts and applications', 'An applied introduction to database design and operations.', 'Wiley', 2020, '13th', 'English', 864, 'Information Technology', 'Textbook', 'Jeffrey A. Hoffer', 'IT-105'),
      ('9780764543854', 'The Art of Computer Programming', 'Volume 1: Fundamental algorithms', 'Foundational algorithms work in classic computer science.', 'Addison-Wesley', 1997, '3rd', 'English', 672, 'Computer Science', 'Reference', 'Donald E. Knuth', 'CS-121'),
      ('9780201896848', 'The Art of Computer Programming', 'Volume 2: Seminumerical algorithms', 'The enduring classic for algorithms and numerical work.', 'Addison-Wesley', 1998, '3rd', 'English', 784, 'Computer Science', 'Reference', 'Donald E. Knuth', 'CS-122'),
      ('9780679601478', 'The Art of Computer Programming', 'Volume 3: Sorting and searching', 'The definitive text on sorting and searching algorithms.', 'Addison-Wesley', 1998, '2nd', 'English', 780, 'Computer Science', 'Reference', 'Donald E. Knuth', 'CS-123'),
      ('9780262035613', 'The Elements of Statistical Learning', 'Data mining, inference, and prediction', 'A key reference on statistical learning and prediction modeling.', 'Springer', 2017, '12th', 'English', 1200, 'Mathematics', 'Research', 'Trevor Hastie', 'MAT-106'),
      ('9780133000260', 'Computer Security', 'Principles and practice', 'A practical survey of security principles and methods.', 'Pearson', 2015, '4th', 'English', 816, 'Information Technology', 'Textbook', 'William Stallings', 'IT-106'),
      ('9780300157570', 'The Scientific Method', 'An introduction to inquiry', 'An engaging overview of scientific reasoning and method.', 'Yale University Press', 2020, '1st', 'English', 240, 'Reference', 'General', 'John D. Barrow', 'REF-102'),
      ('9781118422149', 'Database Design for Mere Mortals', 'A hands-on guide to relational design', 'A clear and practical guide to relational database design.', 'Pearson', 2014, '3rd', 'English', 464, 'Information Technology', 'General', 'Michael J. Hernandez', 'IT-107'),
      ('9781119144200', 'The Data Science Handbook', 'A practical reference', 'A broad and practical compendium on data science.', 'Wiley', 2016, '1st', 'English', 480, 'Computer Science', 'General', 'Field Cady', 'CS-124'),
      ('9780307474254', 'Sapiens', 'A brief history of humankind', 'A sweeping history of human civilization and culture.', 'Harper', 2015, '1st', 'English', 464, 'History', 'General', 'Yuval Noah Harari', 'HIS-104'),
      ('9780812981605', 'The Wright Brothers', 'How they invented the airplane', 'An engaging account of aviation innovators and their work.', 'Vintage', 2021, '1st', 'English', 288, 'History', 'General', 'David McCullough', 'HIS-105'),
      ('9780465093231', 'The Black Swan', 'The impact of the highly improbable', 'An influential work on uncertainty and rare events.', 'Random House', 2010, '2nd', 'English', 400, 'Business', 'Reference', 'Nassim Nicholas Taleb', 'BUS-105'),
      ('9780060850524', 'The Tipping Point', 'How little things can make a big difference', 'A classic exploration of epidemic change in society.', 'Little, Brown', 2000, '1st', 'English', 288, 'Psychology', 'General', 'Malcolm Gladwell', 'PSY-104'),
      ('9781476764662', 'The Power of Myth', 'A timeless look at storytelling', 'Explores mythology and human meaning through conversation.', 'Doubleday', 2018, '1st', 'English', 336, 'Literature', 'Reference', 'Joseph Campbell', 'LIT-115'),
      ('9781593279509', 'Eloquent JavaScript', 'A modern introduction to programming', 'A modern and practical JavaScript guide for today’s developers.', 'No Starch Press', 2018, '3rd', 'English', 472, 'Computer Science', 'Textbook', 'Marijn Haverbeke', 'CS-125'),
      ('9781501143530', 'The Psychology of Money', 'Timeless lessons on wealth, greed, and happiness', 'A readable and practical book on money behavior.', 'Harriman House', 2020, '1st', 'English', 256, 'Business', 'General', 'Morgan Housel', 'BUS-106'),
      ('9780716728740', 'Molecular Cell Biology', 'A cell biology teaching classic', 'A standard work on cell mechanisms and structure.', 'W. H. Freeman', 2013, '7th', 'English', 1152, 'Biology', 'Reference', 'Harvey Lodish', 'BIO-110'),
      ('9781449331818', 'Learning SQL', 'Generate, manipulate, and retrieve data', 'A straightforward introduction to SQL fundamentals and usage.', 'O''Reilly', 2010, '1st', 'English', 360, 'Information Technology', 'General', 'Alan Beaulieu', 'IT-108'),
      ('9781788833573', 'The Art of Statistics', 'Learning from data', 'A readable introduction to statistics and data science.', 'Pelican', 2019, '1st', 'English', 432, 'Mathematics', 'General', 'David Spiegelhalter', 'MAT-107'),
      ('9781032310107', 'Discrete Mathematics and Its Applications', 'A core mathematical text', 'A major guide to discrete mathematics and proof structures.', 'McGraw-Hill', 2022, '8th', 'English', 960, 'Mathematics', 'Textbook', 'Kenneth Rosen', 'MAT-108'),
      ('9780262034712', 'The New Turing Omnibus', 'Sixty-six excursions in computer science', 'An engaging and accessible collection of computer science ideas.', 'CRC Press', 2003, '1st', 'English', 512, 'Computer Science', 'General', 'Alexander K. Dewdney', 'CS-126'),
      ('9780134380385', 'Data Structures and Algorithm Analysis in Java', 'A practical modern text', 'A common reference for core algorithm and data structure study.', 'Pearson', 2014, '3rd', 'English', 768, 'Computer Science', 'Textbook', 'Mark Allen Weiss', 'CS-127'),
      ('9780300070931', 'The Meaning of It All', 'Thoughts of a citizen-scientist', 'A lay-friendly presentation of modern physics and philosophy.', 'Basic Books', 1996, '1st', 'English', 256, 'Physics', 'General', 'Richard P. Feynman', 'PHY-109'),
      ('9781471185579', 'The Great Alone', 'Contemporary fiction', 'An atmospheric novel of survival and identity.', 'HarperCollins', 2018, '1st', 'English', 432, 'Literature', 'Fiction', 'Kristin Hannah', 'LIT-116'),
      ('9780451236074', 'The Secret Life of Bees', 'Novel of growth and community', 'A moving and richly layered story of identity and belonging.', 'Penguin', 2001, '1st', 'English', 336, 'Literature', 'Fiction', 'Sue Monk Kidd', 'LIT-117'),
      ('9780747532699', 'Harry Potter and the Philosopher''s Stone', 'The first Harry Potter novel', 'The start of a magical coming-of-age adventure.', 'Bloomsbury', 1997, '1st', 'English', 223, 'Literature', 'Fiction', 'J. K. Rowling', 'LIT-118'),
      ('9780553380958', 'The Kite Runner', 'A novel of friendship and redemption', 'A powerful story of Afghanistan and personal redemption.', 'Riverhead Books', 2003, '1st', 'English', 372, 'Literature', 'Fiction', 'Khaled Hosseini', 'LIT-119'),
      ('9780141199621', 'The Mill on the Floss', 'Classic novel', 'A richly complex work of family, morality, and social life.', 'Penguin', 1860, '1st', 'English', 768, 'Literature', 'Fiction', 'George Eliot', 'LIT-120')
  ) AS v(isbn, title, subtitle, description, publisher, publication_year, edition, language, pages, category_name, book_type, author_name, shelf_location)
),
inserted_books AS (
  INSERT INTO public.books (
    isbn,
    title,
    subtitle,
    description,
    publisher,
    publication_year,
    edition,
    language,
    pages,
    category_id,
    shelf_location,
    cover_url,
    created_at,
    updated_at,
    book_type
  )
  SELECT
    v.isbn,
    v.title,
    v.subtitle,
    v.description,
    v.publisher,
    v.publication_year,
    v.edition,
    v.language,
    v.pages,
    c.id,
    v.shelf_location,
    NULL,
    now(),
    now(),
    v.book_type
  FROM seed_books v
  JOIN public.categories c ON c.name = v.category_name
  WHERE NOT EXISTS (
    SELECT 1 FROM public.books b WHERE b.isbn = v.isbn
  )
  RETURNING id, isbn
)
INSERT INTO public.book_authors (book_id, author_id, created_at)
SELECT
  ib.id,
  a.id,
  now()
FROM inserted_books ib
JOIN public.authors a ON a.name = (
  SELECT s.author_name
  FROM (
    SELECT * FROM (
      VALUES
        ('9780132350884', 'Robert C. Martin'),
        ('9780201616224', 'Frederick P. Brooks Jr.'),
        ('9780262033848', 'Thomas H. Cormen'),
        ('9780471958697', 'John L. Hennessy'),
        ('9780134092660', 'Alfred V. Aho'),
        ('9781430248992', 'Neil Matthew'),
        ('9780596007126', 'Kathy Sierra'),
        ('9780201528717', 'Brian W. Kernighan'),
        ('9780262528812', 'Harold Abelson'),
        ('9781118807814', 'Al Sweigart'),
        ('9780134594657', 'Abraham Silberschatz'),
        ('9781558608320', 'Jiawei Han'),
        ('9780262037281', 'Ian Goodfellow'),
        ('9781118782292', 'Martin Kleppmann'),
        ('9780596517748', 'Douglas Crockford'),
        ('9781543057212', 'Eric Matthes'),
        ('9780062316097', 'Don Norman'),
        ('9780387986406', 'J. D. Ullman'),
        ('9780262046305', 'Christopher Bishop'),
        ('9781108492538', 'David M. Burton'),
        ('9780471543633', 'James Stewart'),
        ('9780136156734', 'David C. Lay'),
        ('9780393929726', 'Richard P. Feynman'),
        ('9780521721492', 'Hugh D. Young'),
        ('9781138947181', 'W. Thomas Griffith'),
        ('9780470746142', 'Daniel V. Schroeder'),
        ('9780815344322', 'Bruce Alberts'),
        ('9780321831545', 'Lisa A. Urry'),
        ('9781319150694', 'Benjamin A. Pierce'),
        ('9780470565582', 'Jeremy M. Berg'),
        ('9780141199078', 'Jane Austen'),
        ('9780141439518', 'Jane Austen'),
        ('9780141441160', 'Charlotte Brontë'),
        ('9780141441146', 'Emily Brontë'),
        ('9780143039823', 'George Orwell'),
        ('9780156907392', 'George Orwell'),
        ('9780156034040', 'Virginia Woolf'),
        ('9780743273565', 'F. Scott Fitzgerald'),
        ('9780192833651', 'William Shakespeare'),
        ('9780199535569', 'William Shakespeare'),
        ('9780062315007', 'Eric Ries'),
        ('9780887300884', 'Peter F. Drucker'),
        ('9780132960879', 'Michael E. Porter'),
        ('9781259860955', 'Karen Berman'),
        ('9780679741308', 'Daniel Kahneman'),
        ('9780679773153', 'Charles Duhigg'),
        ('9781451687283', 'Russ Harris'),
        ('9780062316110', 'Daniel Lieberman'),
        ('9781328901920', 'Carl Sagan'),
        ('9780674030179', 'Stephen Hawking'),
        ('9780307277671', 'Richard Dawkins'),
        ('9780262550673', 'Michael Sipser'),
        ('9780321189968', 'Abraham Silberschatz'),
        ('9780132856201', 'James F. Kurose'),
        ('9780596529321', 'Nicholas C. Zakas'),
        ('9780135173628', 'Stuart Russell'),
        ('9781119469953', 'Aurélien Géron'),
        ('9780140443948', 'Plato'),
        ('9780679722762', 'Thucydides'),
        ('9780451524935', 'George Orwell'),
        ('9780140442408', 'Homer'),
        ('9780140441470', 'Homer'),
        ('9780142437230', 'Herman Melville'),
        ('9780684801223', 'Ernest Hemingway'),
        ('9780307474278', 'Rebecca Skloot'),
        ('9780743273562', 'Charles Darwin'),
        ('9780306449680', 'James D. Watson'),
        ('9780521797274', 'Alfred North Whitehead'),
        ('9780253205410', 'Stephen Hawking'),
        ('9780198526636', 'M. A. B. Smith'),
        ('9781593279288', 'William Shotts'),
        ('9781119434434', 'Jeffrey A. Hoffer'),
        ('9780764543854', 'Donald E. Knuth'),
        ('9780201896848', 'Donald E. Knuth'),
        ('9780679601478', 'Donald E. Knuth'),
        ('9780262035613', 'Trevor Hastie'),
        ('9780133000260', 'William Stallings'),
        ('9780300157570', 'John D. Barrow'),
        ('9781118422149', 'Michael J. Hernandez'),
        ('9781119144200', 'Field Cady'),
        ('9780307474254', 'Yuval Noah Harari'),
        ('9780812981605', 'David McCullough'),
        ('9780465093231', 'Nassim Nicholas Taleb'),
        ('9780060850524', 'Malcolm Gladwell'),
        ('9781476764662', 'Joseph Campbell'),
        ('9781593279509', 'Marijn Haverbeke'),
        ('9781501143530', 'Morgan Housel'),
        ('9780716728740', 'Harvey Lodish'),
        ('9781449331818', 'Alan Beaulieu'),
        ('9781788833573', 'David Spiegelhalter'),
        ('9781032310107', 'Kenneth Rosen'),
        ('9780262034712', 'Alexander K. Dewdney'),
        ('9780134380385', 'Mark Allen Weiss'),
        ('9780300070931', 'Richard P. Feynman'),
        ('9781471185579', 'Kristin Hannah'),
        ('9780451236074', 'Sue Monk Kidd'),
        ('9780747532699', 'J. K. Rowling'),
        ('9780553380958', 'Khaled Hosseini'),
        ('9780141199621', 'George Eliot')
    ) AS rows(isbn, author_name)
    WHERE rows.isbn = ib.isbn
  )
WHERE NOT EXISTS (
  SELECT 1
  FROM public.book_authors ba
  WHERE ba.book_id = ib.id
    AND ba.author_id = a.id
);

WITH seed_books AS (
  SELECT b.id, b.isbn, b.shelf_location
  FROM public.books b
  WHERE b.isbn IN (
    '9780132350884', '9780201616224', '9780262033848', '9780471958697', '9780134092660', '9781430248992', '9780596007126', '9780201528717', '9780262528812', '9781118807814',
    '9780134594657', '9781558608320', '9780262037281', '9781118782292', '9780596517748', '9781543057212', '9780062316097', '9780387986406', '9780262046305', '9781108492538',
    '9780471543633', '9780136156734', '9780393929726', '9780521721492', '9781138947181', '9780470746142', '9780815344322', '9780321831545', '9781319150694', '9780470565582',
    '9780141199078', '9780141439518', '9780141441160', '9780141441146', '9780143039823', '9780156907392', '9780156034040', '9780743273565', '9780192833651', '9780199535569',
    '9780062315007', '9780887300884', '9780132960879', '9781259860955', '9780679741308', '9780679773153', '9781451687283', '9780062316110', '9781328901920', '9780674030179',
    '9780307277671', '9780262550673', '9780321189968', '9780132856201', '9780596529321', '9780135173628', '9781119469953', '9780140443948', '9780679722762', '9780451524935',
    '9780140442408', '9780140441470', '9780142437230', '9780684801223', '9780307474278', '9780743273562', '9780306449680', '9780521797274', '9780253205410', '9780198526636',
    '9781593279288', '9781119434434', '9780764543854', '9780201896848', '9780679601478', '9780262035613', '9780133000260', '9780300157570', '9781118422149', '9781119144200',
    '9780307474254', '9780812981605', '9780465093231', '9780060850524', '9781476764662', '9781593279509', '9781501143530', '9780716728740', '9781449331818', '9781788833573',
    '9781032310107', '9780262034712', '9780134380385', '9780300070931', '9781471185579', '9780451236074', '9780747532699', '9780553380958', '9780141199621'
  )
)
INSERT INTO public.book_copies (
  book_id,
  accession_number,
  barcode,
  status,
  condition,
  location,
  acquired_date,
  created_at,
  updated_at
)
SELECT
  b.id,
  'ACC-' || replace(b.isbn, '-', '') || '-0' || g.copy_no,
  'BC-' || replace(b.isbn, '-', '') || '-0' || g.copy_no,
  'available',
  'good',
  COALESCE(b.shelf_location, 'A-STACK'),
  current_date - (g.copy_no * 7),
  now(),
  now()
FROM seed_books b
CROSS JOIN LATERAL (
  SELECT 1 AS copy_no
  UNION ALL SELECT 2
) AS g
WHERE NOT EXISTS (
  SELECT 1
  FROM public.book_copies c
  WHERE c.accession_number = 'ACC-' || replace(b.isbn, '-', '') || '-0' || g.copy_no
)
ON CONFLICT (accession_number) DO NOTHING;

-- Validation-friendly summary.
-- This script intentionally does not delete data.
-- Re-running it will only add missing books and copies.
